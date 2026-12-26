/**
 * Runs real CPython (compiled to WebAssembly by Pyodide) inside a Web Worker.
 * The worker keeps the UI responsive and can be terminated to stop long-running code.
 */

let pyodide = null;
let ready = false;

const RESULT_LIMIT = 4000;

function post(message) {
  self.postMessage(message);
}

function lineText(text) {
  const value = String(text ?? '');
  return value.endsWith('\n') ? value : `${value}\n`;
}

/** Flush any text that was written without a final newline (for example print(..., end="")). */
function flushStreams() {
  if (!pyodide) return;
  try {
    pyodide.runPython(`
import sys
for _pystudio_stream in (sys.stdout, sys.stderr):
    try:
        _pystudio_stream.flush()
    except Exception:
        pass
`);
  } catch {
    // User code may have replaced the stream objects; output already printed still arrived.
  }
}

function errorText(error) {
  if (error == null) return 'Unknown error';
  if (typeof error === 'string') return error;
  if (typeof error.message === 'string' && error.message) return error.message;
  try {
    return String(error);
  } catch {
    return 'Unknown error';
  }
}

async function init(indexURL) {
  post({ type: 'status', status: 'loading' });
  try {
    const moduleURL = new URL('pyodide.mjs', indexURL).href;
    const { loadPyodide, version } = await import(/* @vite-ignore */ moduleURL);

    pyodide = await loadPyodide({
      indexURL,
      // Pyodide flushes on newlines and strips them from each callback.
      // Add one newline back for each flushed line.
      stdout: (text) => post({ type: 'stdout', text: lineText(text) }),
      stderr: (text) => post({ type: 'stderr', text: lineText(text) }),
    });

    // PyStudio has no interactive stdin. Fail clearly instead of blocking forever.
    pyodide.runPython(`
import builtins

def _pystudio_no_input(*_args, **_kwargs):
    raise RuntimeError(
        "input() is not supported in PyStudio. Put the value directly in your code."
    )

builtins.input = _pystudio_no_input
`);

    const pythonVersion = pyodide.runPython('import sys; sys.version.split()[0]');
    ready = true;
    post({
      type: 'ready',
      version: String(pythonVersion || ''),
      pyodideVersion: String(version || ''),
    });
  } catch (error) {
    ready = false;
    post({ type: 'init-error', message: errorText(error) });
  }
}

async function run({ id, code, filename }) {
  if (!pyodide || !ready) {
    post({ type: 'done', id, ok: false, durationMs: 0, error: 'Python runtime is not ready.' });
    return;
  }

  const started = performance.now();
  let namespace = null;

  try {
    // A fresh namespace per run keeps scripts independent and avoids stale variables.
    namespace = pyodide.globals.get('dict')();
    const result = await pyodide.runPythonAsync(code, {
      globals: namespace,
      locals: namespace,
      filename,
    });

    let resultRepr;
    if (result !== undefined && result !== null) {
      try {
        const repr = pyodide.globals.get('repr');
        const rawRepr = repr(result);
        resultRepr = typeof rawRepr === 'string' ? rawRepr : String(rawRepr);
      } catch {
        resultRepr = String(result);
      } finally {
        if (typeof result?.destroy === 'function') {
          try {
            result.destroy();
          } catch {
            // The object may already be destroyed by Python.
          }
        }
      }

      if (resultRepr && resultRepr.length > RESULT_LIMIT) {
        resultRepr = `${resultRepr.slice(0, RESULT_LIMIT)}…`;
      }
    }

    flushStreams();
    post({
      type: 'done',
      id,
      ok: true,
      durationMs: Math.max(0, performance.now() - started),
      resultRepr,
    });
  } catch (error) {
    flushStreams();
    post({
      type: 'done',
      id,
      ok: false,
      durationMs: Math.max(0, performance.now() - started),
      error: errorText(error),
    });
  } finally {
    if (namespace) {
      try {
        namespace.destroy();
      } catch {
        // The namespace may already be gone after an interpreter error.
      }
    }
  }
}

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type === 'init') {
    await init(message.indexURL);
  } else if (message.type === 'run') {
    await run(message);
  }
};

self.addEventListener('unhandledrejection', (event) => {
  event.preventDefault();
  post({ type: 'fatal', message: errorText(event.reason) });
});

self.addEventListener('error', (event) => {
  post({ type: 'fatal', message: errorText(event.error || event.message) });
});
