import {
  FONT_DEFAULT,
  FONT_MAX,
  FONT_MIN,
  HISTORY_CODE_LIMIT,
  HISTORY_MAX,
  SAMPLE_CODE,
  SAMPLE_FILENAME,
  STORAGE_KEY,
  TERMINAL_MAX_CHARS,
  TERMINAL_MAX_CHUNKS,
  clamp,
  normalizeFileName,
  sameFileName,
  uid,
} from './constants.js';

const TERMINAL_KINDS = new Set(['meta', 'ok', 'error', 'info', 'stdout', 'stderr', 'result']);

function timestampOf(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function makeFile(name, content, now, openedAt = now) {
  return {
    id: uid('f'),
    name,
    content,
    createdAt: now,
    updatedAt: now,
    openedAt,
  };
}

export function freshData(now = Date.now()) {
  const sample = makeFile(SAMPLE_FILENAME, SAMPLE_CODE, now);
  return {
    version: 1,
    files: [sample],
    currentFileId: sample.id,
    recentIds: [sample.id],
    settings: {
      fontSize: FONT_DEFAULT,
      terminalExpanded: true,
    },
    history: [],
    terminal: [],
    draft: null,
  };
}

function sanitizeFileName(raw, fallbackIndex) {
  if (typeof raw !== 'string' || !raw.trim()) return `file_${fallbackIndex + 1}.py`;
  let name = raw.trim();
  if (!name.toLowerCase().endsWith('.py')) name += '.py';
  return name;
}

function sanitizeData(raw, now) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.files)) {
    return freshData(now);
  }

  const seenIds = new Set();
  const files = [];
  raw.files.forEach((item, index) => {
    if (!item || typeof item !== 'object' || typeof item.content !== 'string') return;
    const id = typeof item.id === 'string' && item.id && !seenIds.has(item.id) ? item.id : uid('f');
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const createdAt = timestampOf(item.createdAt, now);
    const updatedAt = timestampOf(item.updatedAt, createdAt);
    const openedAt = timestampOf(item.openedAt, updatedAt);
    files.push({
      id,
      name: sanitizeFileName(item.name, index),
      content: item.content,
      createdAt,
      updatedAt,
      openedAt,
    });
  });

  if (files.length === 0) return freshData(now);

  let currentFileId = files.some((file) => file.id === raw.currentFileId)
    ? raw.currentFileId
    : files[0].id;

  const recentIds = [];
  if (Array.isArray(raw.recentIds)) {
    for (const id of raw.recentIds) {
      if (seenIds.has(id) && !recentIds.includes(id)) recentIds.push(id);
    }
  }
  if (!recentIds.includes(currentFileId)) recentIds.unshift(currentFileId);

  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const rawFont = Number(rawSettings.fontSize);
  const fontSize = Number.isFinite(rawFont) ? clamp(Math.round(rawFont), FONT_MIN, FONT_MAX) : FONT_DEFAULT;

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((item) => item && typeof item === 'object' && typeof item.fileName === 'string')
        .slice(0, HISTORY_MAX)
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : uid('h'),
          fileName: item.fileName,
          code: typeof item.code === 'string' ? item.code.slice(0, HISTORY_CODE_LIMIT) : '',
          startedAt: timestampOf(item.startedAt, now),
          durationMs: Number.isFinite(item.durationMs) ? Math.max(0, item.durationMs) : 0,
          ok: Boolean(item.ok),
          stopped: Boolean(item.stopped),
        }))
    : [];

  const terminal = [];
  if (Array.isArray(raw.terminal)) {
    for (const item of raw.terminal) {
      if (!item || typeof item !== 'object' || typeof item.text !== 'string' || !item.text) continue;
      terminal.push({
        kind: TERMINAL_KINDS.has(item.kind) ? item.kind : 'stdout',
        text: item.text,
        at: timestampOf(item.at, now),
      });
    }
  }

  let draft = null;
  if (
    raw.draft &&
    typeof raw.draft === 'object' &&
    raw.draft.fileId === currentFileId &&
    typeof raw.draft.content === 'string'
  ) {
    const file = files.find((candidate) => candidate.id === currentFileId);
    if (file && file.content !== raw.draft.content) {
      draft = { fileId: currentFileId, content: raw.draft.content };
    }
  }

  return {
    version: 1,
    files,
    currentFileId,
    recentIds,
    settings: {
      fontSize,
      terminalExpanded: rawSettings.terminalExpanded !== false,
    },
    history,
    terminal,
    draft,
  };
}

export class StudioStore {
  constructor(storage = globalThis.localStorage, now = () => Date.now()) {
    this.storage = storage;
    this.now = now;
    this.storageError = false;
    this.data = this.#load();
  }

  #load() {
    let raw = null;
    try {
      const stored = this.storage?.getItem(STORAGE_KEY);
      if (stored) raw = JSON.parse(stored);
    } catch {
      raw = null;
    }
    return sanitizeData(raw, this.now());
  }

  save() {
    try {
      if (!this.storage) throw new Error('Storage is not available');
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      this.storageError = false;
      return true;
    } catch {
      this.storageError = true;
      return false;
    }
  }

  get files() {
    return this.data.files;
  }

  get currentFile() {
    return this.data.files.find((file) => file.id === this.data.currentFileId) || this.data.files[0];
  }

  getFile(id) {
    return this.data.files.find((file) => file.id === id) || null;
  }

  get filesByRecent() {
    return [...this.data.files].sort((a, b) => b.openedAt - a.openedAt || b.updatedAt - a.updatedAt);
  }

  get recentFiles() {
    const files = this.data.recentIds
      .map((id) => this.getFile(id))
      .filter(Boolean);
    const current = this.currentFile;
    if (current && !files.some((file) => file.id === current.id)) files.unshift(current);
    return files.slice(0, 4);
  }

  get settings() {
    return this.data.settings;
  }

  get history() {
    return this.data.history;
  }

  get terminal() {
    return this.data.terminal;
  }

  #nameTaken(name, exceptId = null) {
    return this.data.files.some((file) => file.id !== exceptId && sameFileName(file.name, name));
  }

  #markRecent(file) {
    this.data.recentIds = [file.id, ...this.data.recentIds.filter((id) => id !== file.id)].slice(0, 6);
  }

  createFile(rawName, content = '') {
    const validation = normalizeFileName(rawName);
    if (!validation.ok) return validation;
    if (this.#nameTaken(validation.name)) {
      return { ok: false, error: 'فایلی با این نام از قبل وجود دارد.' };
    }

    const now = this.now();
    const file = makeFile(validation.name, content, now);
    this.data.files.unshift(file);
    this.data.currentFileId = file.id;
    this.#markRecent(file);
    this.data.draft = null;
    this.save();
    return { ok: true, file };
  }

  openFile(id) {
    const file = this.getFile(id);
    if (!file) return { ok: false, error: 'فایل پیدا نشد.' };
    const now = this.now();
    file.openedAt = now;
    this.data.currentFileId = file.id;
    this.data.draft = null;
    this.#markRecent(file);
    this.save();
    return { ok: true, file };
  }

  renameFile(id, rawName) {
    const file = this.getFile(id);
    if (!file) return { ok: false, error: 'فایل پیدا نشد.' };

    const validation = normalizeFileName(rawName);
    if (!validation.ok) return validation;
    if (this.#nameTaken(validation.name, id)) {
      return { ok: false, error: 'فایلی با این نام از قبل وجود دارد.' };
    }

    file.name = validation.name;
    file.updatedAt = this.now();
    this.save();
    return { ok: true, file };
  }

  deleteFile(id) {
    const file = this.getFile(id);
    if (!file) return { ok: false, error: 'فایل پیدا نشد.' };
    if (this.data.files.length <= 1) {
      return { ok: false, error: 'حداقل یک فایل باید باقی بماند.' };
    }

    this.data.files = this.data.files.filter((candidate) => candidate.id !== id);
    this.data.recentIds = this.data.recentIds.filter((candidate) => candidate !== id);
    if (this.data.draft?.fileId === id) this.data.draft = null;

    if (this.data.currentFileId === id) {
      const next = this.filesByRecent[0];
      next.openedAt = this.now();
      this.data.currentFileId = next.id;
      this.#markRecent(next);
      this.data.draft = null;
    }

    this.save();
    return { ok: true, currentFile: this.currentFile };
  }

  saveCurrent(content) {
    const file = this.currentFile;
    if (!file) return { ok: false, error: 'فایل فعلی پیدا نشد.' };
    const now = this.now();
    file.content = content;
    file.updatedAt = now;
    file.openedAt = now;
    this.data.currentFileId = file.id;
    this.data.draft = null;
    this.#markRecent(file);
    const saved = this.save();
    if (!saved) return { ok: false, error: 'ذخیره‌سازی محلی ناموفق بود.' };
    return { ok: true, file };
  }

  stageDraft(content) {
    const file = this.currentFile;
    if (!file) return;
    if (content === file.content) {
      this.data.draft = null;
    } else {
      this.data.draft = { fileId: file.id, content };
    }
  }

  consumeDraft() {
    const draft = this.data.draft;
    if (!draft) return null;
    const current = this.currentFile;
    if (!current || draft.fileId !== current.id || draft.content === current.content) {
      this.data.draft = null;
      return null;
    }
    return draft.content;
  }

  /** Save the draft and the current file content into one synchronous disk write. */
  commitDraft(content) {
    this.stageDraft(content);
    this.save();
  }

  setSetting(key, value) {
    this.data.settings[key] = value;
    this.save();
  }

  addHistory(entry) {
    this.data.history.unshift({
      id: uid('h'),
      fileName: String(entry.fileName || 'main.py'),
      code: String(entry.code || '').slice(0, HISTORY_CODE_LIMIT),
      startedAt: Number.isFinite(entry.startedAt) ? entry.startedAt : this.now(),
      durationMs: Math.max(0, Number(entry.durationMs) || 0),
      ok: Boolean(entry.ok),
      stopped: Boolean(entry.stopped),
    });
    this.data.history = this.data.history.slice(0, HISTORY_MAX);
    this.save();
  }

  clearHistory() {
    this.data.history = [];
    this.save();
  }

  #trimTerminal() {
    const terminal = this.data.terminal;
    let total = terminal.reduce((sum, item) => sum + item.text.length, 0);
    while (terminal.length > TERMINAL_MAX_CHUNKS || (total > TERMINAL_MAX_CHARS && terminal.length > 1)) {
      total -= terminal[0].text.length;
      terminal.shift();
    }
  }

  addTerminal(kind, text) {
    const chunk = String(text ?? '');
    if (!chunk) return false;
    this.data.terminal.push({
      kind: TERMINAL_KINDS.has(kind) ? kind : 'stdout',
      text: chunk,
      at: this.now(),
    });
    this.#trimTerminal();
    this.save();
    return true;
  }

  clearTerminal() {
    this.data.terminal = [];
    this.save();
  }
}
