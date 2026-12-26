import { describe, expect, it } from 'vitest';
import {
  FONT_DEFAULT,
  FONT_MAX,
  HISTORY_MAX,
  SAMPLE_CODE,
  SAMPLE_FILENAME,
  STORAGE_KEY,
  TERMINAL_MAX_CHARS,
  TERMINAL_MAX_CHUNKS,
} from '../../src/constants.js';
import { StudioStore, freshData } from '../../src/storage.js';

class MemoryStorage {
  constructor() {
    this.map = new Map();
    this.failWrites = false;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

function makeClock(start = 1_700_000_000_000) {
  let current = start;
  const now = () => {
    current += 1000;
    return current;
  };
  now.peek = () => current;
  return now;
}

function makeStore() {
  const storage = new MemoryStorage();
  const clock = makeClock();
  return { storage, clock, store: new StudioStore(storage, clock) };
}

describe('StudioStore: first launch', () => {
  it('creates the beginner sample file and selects it', () => {
    const { store } = makeStore();
    expect(store.files).toHaveLength(1);
    expect(store.currentFile.name).toBe(SAMPLE_FILENAME);
    expect(store.currentFile.content).toBe(SAMPLE_CODE);
    expect(store.recentFiles.map((file) => file.name)).toEqual([SAMPLE_FILENAME]);
    expect(store.settings.fontSize).toBe(FONT_DEFAULT);
  });

  it('recovers from corrupt JSON in local storage', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{not valid json');
    const store = new StudioStore(storage, makeClock());
    expect(store.files).toHaveLength(1);
    expect(store.currentFile.name).toBe(SAMPLE_FILENAME);
  });
});

describe('StudioStore: files and persistence', () => {
  it('saves, reloads and keeps recent files', () => {
    const { storage, store } = makeStore();
    const originalName = store.currentFile.name;

    const created = store.createFile('notes', 'print("draft")\n');
    expect(created.ok).toBe(true);
    expect(created.file.name).toBe('notes.py');

    const saved = store.saveCurrent('print("saved")\n');
    expect(saved.ok).toBe(true);
    expect(store.currentFile.content).toBe('print("saved")\n');

    const reloaded = new StudioStore(storage, makeClock());
    expect(reloaded.currentFile.name).toBe('notes.py');
    expect(reloaded.currentFile.content).toBe('print("saved")\n');
    expect(reloaded.files).toHaveLength(2);
    expect(reloaded.recentFiles.map((file) => file.name)).toEqual(['notes.py', originalName]);

    const opened = reloaded.openFile(reloaded.files.find((file) => file.name === originalName).id);
    expect(opened.ok).toBe(true);
    expect(reloaded.currentFile.name).toBe(originalName);
    expect(reloaded.recentFiles[0].name).toBe(originalName);
  });

  it('auto-appends .py, rejects invalid names and rejects duplicates', () => {
    const { store } = makeStore();

    expect(store.createFile('  ').ok).toBe(false);
    expect(store.createFile('bad/name').ok).toBe(false);
    expect(store.createFile('bad:name').ok).toBe(false);
    expect(store.createFile('.hidden').ok).toBe(false);
    expect(store.createFile('trailing.').ok).toBe(false);

    const first = store.createFile('test');
    expect(first.ok).toBe(true);
    expect(first.file.name).toBe('test.py');

    const duplicate = store.createFile('TEST.PY');
    expect(duplicate.ok).toBe(false);
    expect(duplicate.error).toContain('وجود دارد');

    const exactExtension = store.createFile('script.PY');
    expect(exactExtension.ok).toBe(true);
    expect(exactExtension.file.name).toBe('script.py');
    expect(store.files).toHaveLength(3);
  });

  it('renames a file and keeps names unique', () => {
    const { store } = makeStore();
    const main = store.currentFile;
    const other = store.createFile('other').file;

    expect(store.renameFile(other.id, 'MAIN.py').ok).toBe(false);
    expect(store.renameFile(other.id, 'bad?name').ok).toBe(false);
    expect(store.renameFile('missing', 'x.py').ok).toBe(false);

    const renamed = store.renameFile(other.id, 'renamed');
    expect(renamed.ok).toBe(true);
    expect(store.getFile(other.id).name).toBe('renamed.py');
    expect(store.getFile(main.id).name).toBe(SAMPLE_FILENAME);
  });

  it('deletes files and selects another file when the current one is deleted', () => {
    const { store } = makeStore();
    const main = store.currentFile;
    const other = store.createFile('other').file;

    const result = store.deleteFile(other.id);
    expect(result.ok).toBe(true);
    expect(store.files).toHaveLength(1);
    expect(store.currentFile.id).toBe(main.id);
    expect(store.recentFiles.map((file) => file.id)).not.toContain(other.id);

    // Deleting the last file is not allowed.
    const last = store.deleteFile(main.id);
    expect(last.ok).toBe(false);
    expect(store.files).toHaveLength(1);
  });

  it('deleting a non-current file keeps the editor file', () => {
    const { store } = makeStore();
    const main = store.currentFile;
    const other = store.createFile('other', 'x = 1').file;
    store.openFile(main.id);

    const result = store.deleteFile(other.id);
    expect(result.ok).toBe(true);
    expect(store.currentFile.id).toBe(main.id);
  });
});

describe('StudioStore: unsaved drafts', () => {
  it('restores an unsaved draft after a restart', () => {
    const { storage, store } = makeStore();
    const file = store.currentFile;

    store.stageDraft('print("unsaved")');
    store.save();

    const reloaded = new StudioStore(storage, makeClock());
    expect(reloaded.currentFile.content).toBe(file.content);
    expect(reloaded.consumeDraft()).toBe('print("unsaved")');
  });

  it('drops a draft that matches the saved file or belongs to another file', () => {
    const { storage, store } = makeStore();
    const main = store.currentFile;

    store.stageDraft(main.content);
    store.save();
    expect(new StudioStore(storage, makeClock()).consumeDraft()).toBeNull();

    store.stageDraft('changed');
    store.save();
    const reloaded = new StudioStore(storage, makeClock());
    const other = reloaded.createFile('other', 'x = 1').file;
    reloaded.openFile(other.id);
    expect(reloaded.consumeDraft()).toBeNull();
  });

  it('saving clears the draft', () => {
    const { storage, store } = makeStore();
    store.stageDraft('print("new")');
    store.save();
    expect(store.saveCurrent('print("new")').ok).toBe(true);

    const reloaded = new StudioStore(storage, makeClock());
    expect(reloaded.consumeDraft()).toBeNull();
    expect(reloaded.currentFile.content).toBe('print("new")');
  });
});

describe('StudioStore: terminal and history', () => {
  it('keeps terminal output until it is cleared', () => {
    const { storage, store } = makeStore();
    store.addTerminal('meta', '▶ main.py');
    store.addTerminal('stdout', 'Hello\n');
    store.addTerminal('stdout', 'World\n');

    const reloaded = new StudioStore(storage, makeClock());
    expect(reloaded.terminal.map((chunk) => chunk.text)).toEqual(['▶ main.py', 'Hello\n', 'World\n']);

    reloaded.clearTerminal();
    expect(reloaded.terminal).toHaveLength(0);
    expect(new StudioStore(storage, makeClock()).terminal).toHaveLength(0);
  });

  it('trims terminal output by chunk count and by total size', () => {
    const { store } = makeStore();
    for (let i = 0; i < TERMINAL_MAX_CHUNKS + 50; i += 1) {
      store.addTerminal('stdout', `line ${i}\n`);
    }
    expect(store.terminal.length).toBeLessThanOrEqual(TERMINAL_MAX_CHUNKS);

    store.clearTerminal();
    for (let i = 0; i < 40; i += 1) {
      store.addTerminal('stdout', 'x'.repeat(5000));
    }
    const total = store.terminal.reduce((sum, chunk) => sum + chunk.text.length, 0);
    expect(total).toBeLessThanOrEqual(TERMINAL_MAX_CHARS);
    expect(store.terminal.length).toBeGreaterThan(1);
  });

  it('keeps execution history newest-first and trims old entries', () => {
    const { storage, store } = makeStore();
    for (let i = 0; i < HISTORY_MAX + 5; i += 1) {
      store.addHistory({
        fileName: 'main.py',
        code: `print(${i})`,
        startedAt: 1000 + i,
        durationMs: i,
        ok: i % 2 === 0,
        stopped: false,
      });
    }

    expect(store.history).toHaveLength(HISTORY_MAX);
    expect(store.history[0].code).toBe(`print(${HISTORY_MAX + 4})`);
    expect(store.history[0].ok).toBe((HISTORY_MAX + 4) % 2 === 0);

    const reloaded = new StudioStore(storage, makeClock());
    expect(reloaded.history).toHaveLength(HISTORY_MAX);

    reloaded.clearHistory();
    expect(reloaded.history).toHaveLength(0);
  });
});

describe('StudioStore: settings and storage errors', () => {
  it('clamps an out-of-range font size when loading stored data', () => {
    const storage = new MemoryStorage();
    const data = freshData(1000);
    data.settings.fontSize = 99;
    storage.setItem(STORAGE_KEY, JSON.stringify(data));

    const store = new StudioStore(storage, makeClock());
    expect(store.settings.fontSize).toBe(FONT_MAX);
  });

  it('reports a failed local write on save', () => {
    const { storage, store } = makeStore();
    storage.failWrites = true;
    const result = store.saveCurrent('print("cannot save")');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('ناموفق');
    expect(store.storageError).toBe(true);
  });
});
