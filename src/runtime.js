/**
 * Main-thread client for the Pyodide worker.
 * Events are delivered through `onEvent`:
 *   { type: 'status', status: 'loading' | 'ready' | 'error', ... }
 *   { type: 'stdout' | 'stderr', text }
 *   { type: 'done', id, ok, stopped, durationMs, resultRepr?, error? }
 */
export class PythonRuntime {
  constructor({ indexURL, workerFactory, onEvent }) {
    this.indexURL = indexURL;
    this.workerFactory = workerFactory;
    this.onEvent = onEvent || (() => {});
    this.status = 'idle';
    this.pythonVersion = '';
    this.worker = null;
    this.generation = 0;
    this.currentRun = null;
    this.initError = '';
  }

  get isReady() {
    return this.status === 'ready';
  }

  get isRunning() {
    return this.currentRun !== null;
  }

  #emit(event) {
    try {
      this.onEvent(event);
    } catch (error) {
      console.error('Runtime event handler failed', error);
    }
  }

  #setStatus(status, extra = {}) {
    this.status = status;
    this.#emit({ type: 'status', status, ...extra });
  }

  start() {
    if (this.worker || this.status === 'ready') return;
    this.#spawn();
  }

  #spawn() {
    this.generation += 1;
    const generation = this.generation;
    let worker;

    try {
      worker = this.workerFactory();
    } catch (error) {
      this.worker = null;
      this.initError = error?.message || String(error);
      this.#setStatus('error', { message: this.initError });
      return;
    }

    this.worker = worker;
    this.#setStatus('loading');

    worker.onmessage = (event) => {
      if (generation !== this.generation) return;
      this.#handleMessage(event.data || {});
    };

    worker.onerror = (event) => {
      if (generation !== this.generation) return;
      this.#handleFatal(event?.message || 'The Python worker could not start.');
    };

    worker.onmessageerror = () => {
      if (generation !== this.generation) return;
      this.#handleFatal('The Python worker sent an unreadable message.');
    };

    worker.postMessage({ type: 'init', indexURL: this.indexURL });
  }

  #handleMessage(message) {
    switch (message.type) {
      case 'status': {
        if (message.status === 'loading') this.#setStatus('loading');
        break;
      }
      case 'ready': {
        this.pythonVersion = String(message.version || '');
        this.initError = '';
        this.#setStatus('ready', {
          pythonVersion: this.pythonVersion,
          pyodideVersion: String(message.pyodideVersion || ''),
        });
        break;
      }
      case 'init-error': {
        this.initError = String(message.message || 'Python runtime failed to load.');
        this.#setStatus('error', { message: this.initError });
        break;
      }
      case 'stdout':
        if (this.currentRun) this.#emit({ type: 'stdout', text: String(message.text ?? '') });
        break;
      case 'stderr':
        if (this.currentRun) this.#emit({ type: 'stderr', text: String(message.text ?? '') });
        break;
      case 'done': {
        const run = this.currentRun;
        if (!run || run.id !== message.id) break;
        this.currentRun = null;
        this.#emit({
          type: 'done',
          id: run.id,
          ok: Boolean(message.ok),
          stopped: false,
          durationMs: Math.max(0, Number(message.durationMs) || 0),
          resultRepr: message.resultRepr,
          error: message.error,
        });
        break;
      }
      case 'fatal':
        this.#handleFatal(String(message.message || 'The Python worker stopped unexpectedly.'));
        break;
      default:
        break;
    }
  }

  #handleFatal(message) {
    const run = this.currentRun;
    const worker = this.worker;
    this.currentRun = null;
    this.worker = null;
    this.initError = message;

    try {
      worker?.terminate?.();
    } catch {
      // Ignore termination failures.
    }

    if (run) {
      this.#emit({
        type: 'done',
        id: run.id,
        ok: false,
        stopped: false,
        durationMs: Math.max(0, performance.now() - run.startedAt),
        error: message,
      });
    }

    this.#setStatus('error', { message });
  }

  /**
   * Start a run. The function returns false when the runtime cannot accept it.
   * Completion (success, error, stop) arrives through `onEvent({ type: 'done' })`.
   */
  run(code, filename) {
    if (!this.worker || this.status !== 'ready' || this.currentRun) return false;

    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    this.currentRun = { id, startedAt: performance.now(), filename };
    this.worker.postMessage({ type: 'run', id, code, filename });
    return true;
  }

  /** Stop the current program by terminating the worker, then boot a new runtime. */
  stop() {
    const run = this.currentRun;
    if (!run) return false;

    const worker = this.worker;
    this.currentRun = null;
    this.worker = null;
    this.generation += 1;

    try {
      worker?.terminate?.();
    } catch {
      // Ignore termination failures.
    }

    this.#emit({
      type: 'done',
      id: run.id,
      ok: false,
      stopped: true,
      durationMs: Math.max(0, performance.now() - run.startedAt),
    });

    this.#spawn();
    return true;
  }

  /** Recreate the worker after an initialization failure. */
  retry() {
    if (this.currentRun) return;
    const worker = this.worker;
    this.worker = null;
    this.generation += 1;

    try {
      worker?.terminate?.();
    } catch {
      // Ignore termination failures.
    }

    this.initError = '';
    this.#spawn();
  }

  dispose() {
    this.generation += 1;
    this.currentRun = null;
    const worker = this.worker;
    this.worker = null;
    try {
      worker?.terminate?.();
    } catch {
      // Ignore termination failures.
    }
  }
}
