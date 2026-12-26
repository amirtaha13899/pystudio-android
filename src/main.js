import '@fontsource-variable/vazirmatn';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

import {
  FONT_DEFAULT,
  FONT_MAX,
  FONT_MIN,
  TERMINAL_MAX_CHUNKS,
  clamp,
  faNum,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatTime,
  normalizeFileName,
  sameFileName,
} from './constants.js';
import { createEditor, editorCommands, getUndoRedoState } from './editor.js';
import { icon } from './icons.js';
import { PythonRuntime } from './runtime.js';
import { StudioStore } from './storage.js';

/* -------------------------------------------------------------------------- */
/* DOM references                                                             */
/* -------------------------------------------------------------------------- */

const $ = (id) => document.getElementById(id);

const ui = {
  fileButton: $('fileButton'),
  fileName: $('fileName'),
  dirtyDot: $('dirtyDot'),
  saveButton: $('saveButton'),
  undoButton: $('undoButton'),
  redoButton: $('redoButton'),
  findButton: $('findButton'),
  indentButton: $('indentButton'),
  fontDecrease: $('fontDecrease'),
  fontIncrease: $('fontIncrease'),
  fontSizeValue: $('fontSizeValue'),
  editorHost: $('editor'),
  runtimeOverlay: $('runtimeOverlay'),
  runtimeOverlayText: $('runtimeOverlayText'),
  retryRuntime: $('retryRuntime'),
  terminalSection: $('terminal'),
  terminalToggle: $('terminalToggle'),
  terminalDot: $('terminalDot'),
  terminalStatus: $('terminalStatus'),
  terminalBody: $('terminalBody'),
  historyButton: $('historyButton'),
  clearButton: $('clearButton'),
  runButton: $('runButton'),
  runIcon: $('runIcon'),
  runLabel: $('runLabel'),

  filesOverlay: $('filesOverlay'),
  recentList: $('recentList'),
  allFilesList: $('allFilesList'),
  fileCount: $('fileCount'),
  newFileButton: $('newFileButton'),

  historyOverlay: $('historyOverlay'),
  historyList: $('historyList'),
  historyCount: $('historyCount'),
  clearHistoryButton: $('clearHistoryButton'),

  dialogOverlay: $('dialogOverlay'),
  dialogForm: $('dialogForm'),
  dialogTitle: $('dialogTitle'),
  dialogMessage: $('dialogMessage'),
  dialogFieldWrap: $('dialogFieldWrap'),
  dialogFieldLabel: $('dialogFieldLabel'),
  dialogInput: $('dialogInput'),
  dialogError: $('dialogError'),
  dialogConfirm: $('dialogConfirm'),
  dialogCancel: $('dialogCancel'),

  toast: $('toast'),
  toastIcon: $('toastIcon'),
  toastText: $('toastText'),
};

/* -------------------------------------------------------------------------- */
/* Application state                                                          */
/* -------------------------------------------------------------------------- */

const store = new StudioStore();
let editorView = null;
let currentDirty = false;
let fontSize = clamp(Number(store.settings.fontSize) || FONT_DEFAULT, FONT_MIN, FONT_MAX);
let draftTimer = null;
let toastTimer = null;
let dialogState = null;
let openStreamEl = null;
let renderedChunks = 0;
let activeRun = null;
let isRunning = false;

const TERMINAL_STREAM_KINDS = new Set(['stdout', 'stderr']);

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function makeEl(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = text;
  return node;
}

function showToast(message, tone = 'success') {
  clearTimeout(toastTimer);
  ui.toast.dataset.tone = tone;
  ui.toastText.textContent = message;
  ui.toastIcon.innerHTML = icon(tone === 'error' ? 'alert' : tone === 'info' ? 'clock' : 'check', 16);
  ui.toast.hidden = false;
  ui.toast.classList.remove('is-visible');
  // Restart the entrance animation.
  void ui.toast.offsetWidth;
  ui.toast.classList.add('is-visible');

  toastTimer = setTimeout(() => {
    ui.toast.classList.remove('is-visible');
    toastTimer = setTimeout(() => {
      ui.toast.hidden = true;
    }, 220);
  }, 2400);
}

/* -------------------------------------------------------------------------- */
/* Header, toolbar and editor state                                           */
/* -------------------------------------------------------------------------- */

function updateFileHeader() {
  const file = store.currentFile;
  if (!file) return;
  ui.fileName.textContent = file.name;
  ui.dirtyDot.hidden = !currentDirty;
  ui.fileButton.classList.toggle('is-dirty', currentDirty);
  const stateText = currentDirty ? ' — تغییرات ذخیره‌نشده' : '';
  ui.fileButton.setAttribute('aria-label', `مدیریت فایل‌ها — فایل فعلی ${file.name}${stateText}`);
  ui.fileButton.title = currentDirty ? 'فایل فعلی — تغییرات ذخیره‌نشده' : 'فایل‌ها';
}

function updateToolbar() {
  const { canUndo, canRedo } = getUndoRedoState(editorView);
  ui.undoButton.disabled = !canUndo;
  ui.redoButton.disabled = !canRedo;
}

function applyFontSize() {
  ui.fontSizeValue.textContent = faNum(fontSize);
  ui.editorHost.style.setProperty('--code-size', `${fontSize}px`);
  ui.fontDecrease.disabled = fontSize <= FONT_MIN;
  ui.fontIncrease.disabled = fontSize >= FONT_MAX;
}

function changeFontSize(delta) {
  const next = clamp(fontSize + delta, FONT_MIN, FONT_MAX);
  if (next === fontSize) return;
  fontSize = next;
  applyFontSize();
  store.setSetting('fontSize', fontSize);
  editorView.requestMeasure();
}

function handleDocChange(code) {
  const file = store.currentFile;
  currentDirty = code !== file.content;
  updateFileHeader();
  updateToolbar();

  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    store.commitDraft(editorView.state.doc.toString());
  }, 250);
}

function handleFocusChange(focused) {
  // Make room for the Android keyboard. The terminal opens again when code runs.
  if (focused && store.settings.terminalExpanded) {
    setTerminalExpanded(false);
  }
}

function persistDraftNow() {
  clearTimeout(draftTimer);
  if (!editorView) return;
  store.commitDraft(editorView.state.doc.toString());
}

/** Enter the current file into the editor without adding an undo step. */
function loadCurrentFileIntoEditor() {
  const file = store.currentFile;
  const draft = store.consumeDraft();
  const content = draft ?? file.content;

  editorView.setStudioDocument(content);
  currentDirty = draft !== null;

  updateFileHeader();
  updateToolbar();
}

function handleSave() {
  clearTimeout(draftTimer);
  const code = editorView.state.doc.toString();
  const result = store.saveCurrent(code);
  if (!result.ok) {
    showToast(result.error || 'ذخیره‌سازی ناموفق بود.', 'error');
    return false;
  }
  currentDirty = false;
  updateFileHeader();
  updateToolbar();
  showToast('فایل ذخیره شد.', 'success');
  return true;
}

function commitBeforeSwitch() {
  clearTimeout(draftTimer);
  return store.saveCurrent(editorView.state.doc.toString());
}

/* -------------------------------------------------------------------------- */
/* Terminal                                                                   */
/* -------------------------------------------------------------------------- */

function setTerminalExpanded(expanded, { persist = true } = {}) {
  ui.terminalSection.classList.toggle('is-expanded', expanded);
  ui.terminalToggle.setAttribute('aria-expanded', String(expanded));
  ui.terminalBody.hidden = !expanded;
  if (persist) store.setSetting('terminalExpanded', expanded);
  if (expanded) requestAnimationFrame(() => scrollTerminalToBottom());
}

function isTerminalNearBottom() {
  const { scrollTop, scrollHeight, clientHeight } = ui.terminalBody;
  return scrollHeight - scrollTop - clientHeight < 56;
}

function scrollTerminalToBottom() {
  ui.terminalBody.scrollTop = ui.terminalBody.scrollHeight;
}

function makeTerminalEmpty() {
  const empty = makeEl('div', 'terminal-empty');
  empty.dir = 'rtl';
  empty.appendChild(makeEl('div', 'terminal-empty-title', 'هنوز خروجی‌ای اینجا نیست.'));
  empty.appendChild(
    makeEl(
      'div',
      'terminal-empty-hint',
      'دکمه «اجرای کد» را بزن. برای دیدن مقدار یک عبارت، آن را در خط آخر بنویس (مثلاً \u20662 + 2\u2069).'
    )
  );
  return empty;
}

function appendChunkToDom(kind, text) {
  if (TERMINAL_STREAM_KINDS.has(kind)) {
    if (!openStreamEl) {
      openStreamEl = makeEl('pre', 'log-stream');
      ui.terminalBody.appendChild(openStreamEl);
    }
    const span = makeEl('span', kind === 'stderr' ? 'log-err' : 'log-out', text);
    openStreamEl.appendChild(span);
    return;
  }

  openStreamEl = null;
  // Blocks are laid out one below another, so drop the trailing line break
  // that was stored for the old line-by-line renderer.
  const blockText = text.replace(/\n+$/, '');
  const block = makeEl('div', `log-block log-${kind}`, blockText);
  if (kind === 'meta') block.dir = 'auto';
  else if (kind === 'info' || kind === 'ok') block.dir = 'auto';
  else if (kind === 'error' || kind === 'result') block.dir = 'ltr';
  ui.terminalBody.appendChild(block);
}

function renderTerminalFull({ scroll = false } = {}) {
  ui.terminalBody.replaceChildren();
  openStreamEl = null;
  renderedChunks = 0;

  if (store.terminal.length === 0) {
    ui.terminalBody.appendChild(makeTerminalEmpty());
  } else {
    for (const chunk of store.terminal) appendChunkToDom(chunk.kind, chunk.text);
  }

  renderedChunks = store.terminal.length;
  if (scroll) requestAnimationFrame(() => scrollTerminalToBottom());
}

function appendTerminal(kind, text, { forceScroll = false } = {}) {
  if (!text) return;
  const nearBottom = isTerminalNearBottom();
  ui.terminalBody.querySelector('.terminal-empty')?.remove();
  store.addTerminal(kind, text);
  appendChunkToDom(kind, text);
  renderedChunks += 1;

  if (renderedChunks > TERMINAL_MAX_CHUNKS + 40) {
    renderTerminalFull();
  }

  if (forceScroll || nearBottom) requestAnimationFrame(() => scrollTerminalToBottom());
}

/* -------------------------------------------------------------------------- */
/* Runtime UI                                                                 */
/* -------------------------------------------------------------------------- */

function updateRunButton() {
  const status = runtime.status;
  ui.runButton.classList.toggle('is-running', isRunning);
  ui.runButton.classList.toggle('is-loading', !isRunning && status !== 'ready' && status !== 'error');

  if (isRunning) {
    ui.runButton.disabled = false;
    ui.runButton.removeAttribute('aria-busy');
    ui.runIcon.innerHTML = icon('stop', 20);
    ui.runLabel.textContent = 'توقف اجرا';
    ui.runButton.setAttribute('aria-label', 'توقف اجرای کد');
  } else if (status === 'ready') {
    ui.runButton.disabled = false;
    ui.runButton.removeAttribute('aria-busy');
    ui.runIcon.innerHTML = icon('play', 20);
    ui.runLabel.textContent = 'اجرای کد';
    ui.runButton.setAttribute('aria-label', 'اجرای کد پایتون');
  } else if (status === 'error') {
    ui.runButton.disabled = true;
    ui.runButton.removeAttribute('aria-busy');
    ui.runIcon.innerHTML = icon('alert', 19);
    ui.runLabel.textContent = 'پایتون آماده نیست';
    ui.runButton.setAttribute('aria-label', 'پایتون آماده نیست');
  } else {
    ui.runButton.disabled = true;
    ui.runButton.setAttribute('aria-busy', 'true');
    ui.runIcon.innerHTML = '<span class="btn-spinner" aria-hidden="true"></span>';
    ui.runLabel.textContent = 'در حال آماده‌سازی پایتون…';
    ui.runButton.setAttribute('aria-label', 'در حال آماده‌سازی پایتون');
  }
}

function updateRuntimeUi() {
  const status = runtime.status;
  const restarted = Boolean(runtime.pythonVersion);

  ui.terminalDot.dataset.state = isRunning ? 'running' : status;

  let statusText;
  if (isRunning) statusText = 'در حال اجرا…';
  else if (status === 'ready') statusText = runtime.pythonVersion ? `آماده • Python ${runtime.pythonVersion}` : 'آماده';
  else if (status === 'error') statusText = 'خطا در راه‌اندازی';
  else statusText = 'در حال آماده‌سازی…';

  ui.terminalStatus.textContent = statusText;
  ui.terminalStatus.title = status === 'error' ? runtime.initError || statusText : statusText;

  if (!isRunning && status === 'loading') {
    ui.runtimeOverlay.hidden = false;
    ui.runtimeOverlay.dataset.state = 'loading';
    ui.runtimeOverlay.title = '';
    ui.runtimeOverlay.querySelector('.spinner').hidden = false;
    ui.runtimeOverlayText.textContent = restarted ? 'در حال راه‌اندازی دوباره پایتون…' : 'در حال آماده‌سازی پایتون…';
    ui.retryRuntime.hidden = true;
  } else if (!isRunning && status === 'error') {
    ui.runtimeOverlay.hidden = false;
    ui.runtimeOverlay.dataset.state = 'error';
    ui.runtimeOverlay.title = runtime.initError || '';
    ui.runtimeOverlay.querySelector('.spinner').hidden = true;
    ui.runtimeOverlayText.textContent = 'راه‌اندازی پایتون ناموفق بود.';
    ui.retryRuntime.hidden = false;
  } else {
    ui.runtimeOverlay.hidden = true;
    ui.runtimeOverlay.querySelector('.spinner').hidden = false;
  }

  updateRunButton();
}

/* -------------------------------------------------------------------------- */
/* Running Python                                                             */
/* -------------------------------------------------------------------------- */

function hideKeyboard() {
  if (editorView) editorView.contentDOM.blur();
  if (Capacitor.isNativePlatform()) {
    Keyboard.hide().catch(() => {});
  }
}

function handleRun() {
  if (isRunning) {
    runtime.stop();
    return;
  }

  if (runtime.status === 'error') {
    showToast('پایتون آماده نیست. دکمه «تلاش دوباره» را بزن.', 'error');
    return;
  }
  if (runtime.status !== 'ready') {
    showToast('پایتون در حال آماده‌سازی است. چند لحظه صبر کن.', 'info');
    return;
  }

  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    setTerminalExpanded(true);
    appendTerminal('info', 'کدی برای اجرا وجود ندارد. اول چند خط کد پایتون بنویس.\n', { forceScroll: true });
    showToast('کدی برای اجرا وجود ندارد.', 'info');
    return;
  }

  hideKeyboard();
  const fileName = store.currentFile.name;
  const startedAt = Date.now();
  activeRun = { fileName, code, startedAt };

  setTerminalExpanded(true);
  appendTerminal('meta', `▶ ${fileName}  •  ${formatTime(startedAt)}\n`, { forceScroll: true });

  const accepted = runtime.run(code, fileName);
  if (!accepted) {
    activeRun = null;
    isRunning = false;
    appendTerminal('error', 'موتور پایتون آماده اجرا نیست. دوباره تلاش کن.\n');
    updateRuntimeUi();
    return;
  }

  isRunning = true;
  updateRuntimeUi();
}

function handleRunDone(event) {
  const run = activeRun;
  activeRun = null;
  isRunning = false;

  if (!run) {
    updateRuntimeUi();
    return;
  }

  if (event.stopped) {
    appendTerminal('info', '⏹ اجرا توسط کاربر متوقف شد.\n');
  } else if (event.ok) {
    if (typeof event.resultRepr === 'string' && event.resultRepr.length > 0) {
      appendTerminal('result', event.resultRepr);
    }
    appendTerminal('ok', `✓ اجرا با موفقیت انجام شد • ${formatDuration(event.durationMs)}\n`);
  } else {
    appendTerminal('error', `${event.error || 'خطای ناشناخته'}\n`);
    appendTerminal('error', `✗ اجرا با خطا متوقف شد • ${formatDuration(event.durationMs)}\n`);
  }

  store.addHistory({
    fileName: run.fileName,
    code: run.code,
    startedAt: run.startedAt,
    durationMs: event.durationMs,
    ok: Boolean(event.ok) && !event.stopped,
    stopped: Boolean(event.stopped),
  });

  if (!ui.historyOverlay.hidden) renderHistorySheet();
  updateRuntimeUi();
}

function handleRuntimeEvent(event) {
  switch (event.type) {
    case 'status':
      updateRuntimeUi();
      break;
    case 'stdout':
    case 'stderr':
      if (activeRun) appendTerminal(event.type, event.text);
      break;
    case 'done':
      handleRunDone(event);
      break;
    default:
      break;
  }
}

const runtime = new PythonRuntime({
  indexURL: new URL('./pyodide/', document.baseURI).href,
  workerFactory: () => new Worker(new URL('./python.worker.js', import.meta.url), { type: 'module' }),
  onEvent: handleRuntimeEvent,
});

/* -------------------------------------------------------------------------- */
/* Dialogs                                                                    */
/* -------------------------------------------------------------------------- */

function openDialog({ mode, title, message, fieldLabel = 'نام فایل', initial = '', confirmText = 'تأیید', danger = false, validate = null, selectBase = false }) {
  return new Promise((resolve) => {
    dialogState = { resolve, mode, validate };
    ui.dialogTitle.textContent = title;
    ui.dialogMessage.textContent = message || '';
    ui.dialogMessage.hidden = !message;
    ui.dialogConfirm.textContent = confirmText;
    ui.dialogConfirm.classList.toggle('is-danger', danger);
    ui.dialogFieldWrap.hidden = mode !== 'prompt';
    ui.dialogError.hidden = true;
    ui.dialogError.textContent = '';
    ui.dialogInput.setCustomValidity('');

    if (mode === 'prompt') {
      ui.dialogFieldLabel.textContent = fieldLabel;
      ui.dialogInput.value = initial;
    }

    ui.dialogOverlay.hidden = false;

    requestAnimationFrame(() => {
      if (mode === 'prompt') {
        ui.dialogInput.focus();
        const lower = initial.toLowerCase();
        const dot = lower.lastIndexOf('.py');
        if (selectBase && dot > 0) ui.dialogInput.setSelectionRange(0, dot);
        else ui.dialogInput.select();
      } else {
        ui.dialogConfirm.focus();
      }
    });
  });
}

function closeDialog(value) {
  if (!dialogState) return;
  const { resolve } = dialogState;
  dialogState = null;
  ui.dialogOverlay.hidden = true;
  ui.dialogInput.blur();
  resolve(value);
}

function validateNewName(rawName, exceptId = null) {
  const validation = normalizeFileName(rawName);
  if (!validation.ok) return validation;
  if (store.files.some((file) => file.id !== exceptId && sameFileName(file.name, validation.name))) {
    return { ok: false, error: 'فایلی با این نام از قبل وجود دارد.' };
  }
  return { ok: true, value: validation.name };
}

function submitDialog(event) {
  event.preventDefault();
  if (!dialogState) return;

  if (dialogState.mode !== 'prompt') {
    closeDialog(true);
    return;
  }

  const raw = ui.dialogInput.value;
  const result = dialogState.validate ? dialogState.validate(raw) : validateNewName(raw);
  if (!result.ok) {
    ui.dialogError.textContent = result.error;
    ui.dialogError.hidden = false;
    ui.dialogInput.focus();
    return;
  }

  closeDialog(result.value ?? true);
}

/* -------------------------------------------------------------------------- */
/* Files                                                                      */
/* -------------------------------------------------------------------------- */

function blockWhileRunning() {
  if (!isRunning) return false;
  showToast('تا پایان اجرا یا توقف آن صبر کن.', 'info');
  return true;
}

function suggestNewFileName() {
  for (let i = 1; i < 1000; i += 1) {
    const candidate = i === 1 ? 'program.py' : `program_${i}.py`;
    if (!store.files.some((file) => sameFileName(file.name, candidate))) return candidate;
  }
  return `program_${Date.now()}.py`;
}

function closeFilesSheet() {
  ui.filesOverlay.hidden = true;
  ui.fileButton.focus({ preventScroll: true });
}

function openFilesSheet() {
  renderFilesSheet();
  ui.filesOverlay.hidden = false;
  requestAnimationFrame(() => ui.newFileButton.focus({ preventScroll: true }));
}

function makeRecentChip(file) {
  const current = file.id === store.currentFile.id;
  const chip = makeEl('button', `recent-chip${current ? ' is-current' : ''}`);
  chip.type = 'button';
  chip.dataset.openFile = file.id;
  chip.setAttribute('aria-label', `باز کردن ${file.name}`);

  chip.appendChild(makeEl('span', 'recent-badge', 'PY'));

  const body = makeEl('span', 'recent-body');
  const name = makeEl('span', 'recent-name', file.name);
  name.dir = 'ltr';
  body.appendChild(name);
  body.appendChild(makeEl('span', 'recent-meta', `آخرین باز شدن: ${formatDateTime(file.openedAt)}`));
  chip.appendChild(body);

  if (current) chip.appendChild(makeEl('span', 'current-dot', 'فعال'));

  return chip;
}

function makeFileRow(file) {
  const current = file.id === store.currentFile.id;
  const row = makeEl('div', `file-row${current ? ' is-current' : ''}`);
  row.dataset.fileId = file.id;

  const openBtn = makeEl('button', 'file-open');
  openBtn.type = 'button';
  openBtn.dataset.action = 'open';
  openBtn.setAttribute('aria-label', `باز کردن ${file.name}`);
  openBtn.appendChild(makeEl('span', 'file-badge', 'PY'));

  const info = makeEl('span', 'file-info');
  const name = makeEl('span', 'file-name', file.name);
  name.dir = 'ltr';
  info.appendChild(name);
  info.appendChild(
    makeEl('span', 'file-meta', `آخرین تغییر: ${formatDateTime(file.updatedAt)} • ${formatBytes(file.content.length)}`)
  );
  openBtn.appendChild(info);

  if (current) openBtn.appendChild(makeEl('span', 'current-badge', 'فعال'));
  row.appendChild(openBtn);

  const renameBtn = makeEl('button', 'row-action');
  renameBtn.type = 'button';
  renameBtn.dataset.action = 'rename';
  renameBtn.title = 'تغییر نام';
  renameBtn.setAttribute('aria-label', `تغییر نام ${file.name}`);
  renameBtn.innerHTML = icon('edit', 16);
  row.appendChild(renameBtn);

  const deleteBtn = makeEl('button', 'row-action row-action-danger');
  deleteBtn.type = 'button';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.title = 'حذف فایل';
  deleteBtn.setAttribute('aria-label', `حذف ${file.name}`);
  deleteBtn.innerHTML = icon('trash', 16);
  row.appendChild(deleteBtn);

  return row;
}

function renderFilesSheet() {
  const recent = store.recentFiles;
  ui.recentList.replaceChildren(...recent.map(makeRecentChip));
  ui.allFilesList.replaceChildren(...store.filesByRecent.map(makeFileRow));
  ui.fileCount.textContent = faNum(store.files.length);
}

async function createNewFileFlow() {
  if (blockWhileRunning()) return;

  const name = await openDialog({
    mode: 'prompt',
    title: 'فایل جدید',
    message: 'یک نام برای فایل پایتون جدید انتخاب کن.',
    fieldLabel: 'نام فایل',
    initial: suggestNewFileName(),
    confirmText: 'ساختن فایل',
    validate: (raw) => validateNewName(raw),
  });
  if (!name) return;

  const saved = commitBeforeSwitch();
  if (!saved.ok) {
    showToast(saved.error || 'ذخیره‌سازی فایل فعلی ناموفق بود.', 'error');
    return;
  }

  const created = store.createFile(name, '');
  if (!created.ok) {
    showToast(created.error, 'error');
    return;
  }

  loadCurrentFileIntoEditor();
  renderFilesSheet();
  closeFilesSheet();
  showToast('فایل جدید ساخته شد.', 'success');
}

function openFileFlow(id) {
  if (blockWhileRunning()) return;
  const target = store.getFile(id);
  if (!target) {
    showToast('فایل پیدا نشد.', 'error');
    return;
  }
  if (id === store.currentFile.id) {
    closeFilesSheet();
    return;
  }

  const saved = commitBeforeSwitch();
  if (!saved.ok) {
    showToast(saved.error || 'ذخیره‌سازی فایل فعلی ناموفق بود.', 'error');
    return;
  }

  const opened = store.openFile(id);
  if (!opened.ok) {
    showToast(opened.error, 'error');
    return;
  }

  loadCurrentFileIntoEditor();
  renderFilesSheet();
  closeFilesSheet();
}

async function renameFileFlow(id) {
  if (blockWhileRunning()) return;
  const file = store.getFile(id);
  if (!file) return;

  const newName = await openDialog({
    mode: 'prompt',
    title: 'تغییر نام فایل',
    message: 'نام جدید فایل را وارد کن.',
    fieldLabel: 'نام فایل',
    initial: file.name,
    selectBase: true,
    confirmText: 'ذخیره نام',
    validate: (raw) => validateNewName(raw, id),
  });
  if (!newName) return;
  if (newName === file.name) return;

  const renamed = store.renameFile(id, newName);
  if (!renamed.ok) {
    showToast(renamed.error, 'error');
    return;
  }

  if (id === store.currentFile.id) updateFileHeader();
  renderFilesSheet();
  showToast('نام فایل تغییر کرد.', 'success');
}

async function deleteFileFlow(id) {
  if (blockWhileRunning()) return;
  const file = store.getFile(id);
  if (!file) return;

  if (store.files.length <= 1) {
    showToast('حداقل یک فایل باید باقی بماند.', 'info');
    return;
  }

  const confirmed = await openDialog({
    mode: 'confirm',
    title: 'حذف فایل',
    message: `فایل «${file.name}» برای همیشه حذف می‌شود. این کار قابل بازگشت نیست.`,
    confirmText: 'حذف فایل',
    danger: true,
  });
  if (!confirmed) return;

  const wasCurrent = id === store.currentFile.id;
  if (wasCurrent) clearTimeout(draftTimer);

  const result = store.deleteFile(id);
  if (!result.ok) {
    showToast(result.error, 'error');
    return;
  }

  if (wasCurrent) loadCurrentFileIntoEditor();
  renderFilesSheet();
  showToast('فایل حذف شد.', 'success');
}

/* -------------------------------------------------------------------------- */
/* History                                                                    */
/* -------------------------------------------------------------------------- */

function makeCodePreview(code) {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let preview = lines.slice(0, 4).join('\n');
  if (preview.length > 280) preview = `${preview.slice(0, 280)}…`;
  else if (lines.length > 4) preview += '\n…';
  return preview;
}

function closeHistorySheet() {
  ui.historyOverlay.hidden = true;
  ui.historyButton.focus({ preventScroll: true });
}

function openHistorySheet() {
  renderHistorySheet();
  ui.historyOverlay.hidden = false;
  requestAnimationFrame(() => ui.clearHistoryButton.focus({ preventScroll: true }));
}

function makeHistoryItem(entry) {
  const item = makeEl('article', 'history-item');
  const state = entry.stopped ? 'stopped' : entry.ok ? 'ok' : 'error';
  item.dataset.state = state;

  const top = makeEl('div', 'history-top');
  const badge = makeEl('span', 'history-badge');
  badge.innerHTML = icon(entry.stopped ? 'stop' : entry.ok ? 'check' : 'close', 14);
  top.appendChild(badge);

  const name = makeEl('span', 'history-name', entry.fileName);
  name.dir = 'ltr';
  top.appendChild(name);
  top.appendChild(makeEl('span', 'history-state', state === 'stopped' ? 'متوقف‌شده' : state === 'ok' ? 'موفق' : 'خطا'));
  item.appendChild(top);

  item.appendChild(
    makeEl('div', 'history-meta', `${formatDateTime(entry.startedAt)} • ${formatDuration(entry.durationMs)}`)
  );

  const code = makeEl('pre', 'history-code', makeCodePreview(entry.code));
  code.dir = 'ltr';
  item.appendChild(code);

  return item;
}

function renderHistorySheet() {
  const items = store.history;
  ui.historyCount.textContent = items.length ? `${faNum(items.length)} اجرای ذخیره‌شده` : '';
  ui.clearHistoryButton.disabled = items.length === 0;
  ui.historyList.replaceChildren();

  if (items.length === 0) {
    const empty = makeEl('div', 'history-empty');
    empty.appendChild(makeEl('div', 'history-empty-title', 'هنوز اجرایی ثبت نشده است.'));
    empty.appendChild(makeEl('div', 'history-empty-hint', 'کدی را اجرا کن تا نتیجه و زمان آن اینجا نمایش داده شود.'));
    ui.historyList.appendChild(empty);
    return;
  }

  for (const entry of items) ui.historyList.appendChild(makeHistoryItem(entry));
}

/* -------------------------------------------------------------------------- */
/* Event wiring                                                               */
/* -------------------------------------------------------------------------- */

function bindEvents() {
  ui.saveButton.addEventListener('click', handleSave);
  ui.fileButton.addEventListener('click', openFilesSheet);
  ui.runButton.addEventListener('click', handleRun);
  ui.retryRuntime.addEventListener('click', () => runtime.retry());

  ui.undoButton.addEventListener('click', () => {
    editorCommands.undo(editorView);
    editorView.focus();
    updateToolbar();
  });

  ui.redoButton.addEventListener('click', () => {
    editorCommands.redo(editorView);
    editorView.focus();
    updateToolbar();
  });

  ui.findButton.addEventListener('click', () => {
    setTerminalExpanded(false);
    editorCommands.openSearchPanel(editorView);
  });

  ui.indentButton.addEventListener('click', () => {
    editorCommands.indentMore(editorView);
    editorView.focus();
    updateToolbar();
  });

  ui.fontDecrease.addEventListener('click', () => changeFontSize(-1));
  ui.fontIncrease.addEventListener('click', () => changeFontSize(1));

  ui.terminalToggle.addEventListener('click', () => {
    setTerminalExpanded(!store.settings.terminalExpanded);
  });

  ui.clearButton.addEventListener('click', () => {
    store.clearTerminal();
    renderTerminalFull({ scroll: true });
    if (store.storageError) showToast('پاک کردن خروجی در حافظه ذخیره نشد.', 'error');
  });

  ui.historyButton.addEventListener('click', openHistorySheet);
  ui.clearHistoryButton.addEventListener('click', () => {
    if (store.history.length === 0) return;
    store.clearHistory();
    renderHistorySheet();
    showToast('تاریخچه اجرا پاک شد.', 'success');
  });

  // Files sheet
  ui.filesOverlay.addEventListener('click', (event) => {
    if (event.target.closest('[data-close="files"]')) closeFilesSheet();
  });

  ui.newFileButton.addEventListener('click', createNewFileFlow);

  ui.recentList.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-open-file]');
    if (chip) openFileFlow(chip.dataset.openFile);
  });

  ui.allFilesList.addEventListener('click', (event) => {
    const row = event.target.closest('.file-row');
    if (!row) return;
    const id = row.dataset.fileId;
    const action = event.target.closest('[data-action]')?.dataset.action || 'open';
    if (action === 'open') openFileFlow(id);
    else if (action === 'rename') renameFileFlow(id);
    else if (action === 'delete') deleteFileFlow(id);
  });

  // History sheet
  ui.historyOverlay.addEventListener('click', (event) => {
    if (event.target.closest('[data-close="history"]')) closeHistorySheet();
  });

  // Dialog
  ui.dialogForm.addEventListener('submit', submitDialog);
  ui.dialogCancel.addEventListener('click', () => closeDialog(null));
  ui.dialogOverlay.addEventListener('click', (event) => {
    if (event.target.closest('[data-dialog-cancel]')) closeDialog(null);
  });
  ui.dialogInput.addEventListener('input', () => {
    if (!ui.dialogError.hidden) {
      ui.dialogError.hidden = true;
      ui.dialogError.textContent = '';
    }
  });

  // Keyboard shortcuts for hardware keyboards and desktop testing.
  window.addEventListener(
    'keydown',
    (event) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (event.key === 'Escape') {
        if (dialogState) {
          event.preventDefault();
          closeDialog(null);
        } else if (!ui.filesOverlay.hidden) {
          event.preventDefault();
          closeFilesSheet();
        } else if (!ui.historyOverlay.hidden) {
          event.preventDefault();
          closeHistorySheet();
        }
        return;
      }

      if (!mod || event.altKey) return;

      if (key === 's') {
        event.preventDefault();
        event.stopPropagation();
        handleSave();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        handleRun();
      }
    },
    true
  );

  // Never lose unsaved code when Android backgrounds or closes the app.
  window.addEventListener('pagehide', persistDraftNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persistDraftNow();
  });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

function init() {
  const initialDraft = store.consumeDraft();

  editorView = createEditor({
    parent: ui.editorHost,
    doc: initialDraft ?? store.currentFile.content,
    onChange: handleDocChange,
    onFocusChange: handleFocusChange,
    onSelectionChange: updateToolbar,
  });

  currentDirty = initialDraft !== null;

  applyFontSize();
  updateFileHeader();
  updateToolbar();

  ui.terminalBody.hidden = !store.settings.terminalExpanded;
  ui.terminalSection.classList.toggle('is-expanded', store.settings.terminalExpanded);
  ui.terminalToggle.setAttribute('aria-expanded', String(store.settings.terminalExpanded));
  renderTerminalFull({ scroll: true });

  // Keep `fontSize` and the store in sync if an older value was clamped.
  fontSize = clamp(Number(store.settings.fontSize) || FONT_DEFAULT, FONT_MIN, FONT_MAX);
  applyFontSize();

  bindEvents();
  renderFilesSheet();
  renderHistorySheet();

  runtime.start();
  updateRuntimeUi();
}

init();
