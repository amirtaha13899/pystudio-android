export const APP_VERSION = '1.0.0';
export const STORAGE_KEY = 'pystudio:data:v1';

export const FILE_EXTENSION = '.py';
export const MAX_FILE_NAME_LENGTH = 48;
export const FONT_MIN = 12;
export const FONT_MAX = 24;
export const FONT_DEFAULT = 15;

export const TERMINAL_MAX_CHUNKS = 600;
export const TERMINAL_MAX_CHARS = 120000;
export const HISTORY_MAX = 60;
export const HISTORY_CODE_LIMIT = 4000;
export const RESULT_TEXT_LIMIT = 4000;

export const SAMPLE_FILENAME = 'main.py';

export const SAMPLE_CODE = `# به PyStudio خوش آمدید!
# کد را تغییر بده و دکمه «اجرای کد» را بزن.

name = "Programmer"


def greet(person):
    return f"Hello, {person}!"


for i in range(1, 4):
    print(greet(name), i)

numbers = [1, 2, 3, 4, 5]
total = sum(numbers)
print("Sum:", total)

if total > 10:
    print("This is a big sum.")
else:
    print("This is a small sum.")
`;

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Convert Latin digits (and a decimal point) to Persian digits. */
export function faNum(value) {
  return String(value)
    .replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)])
    .replace('.', '٫');
}

export function uid(prefix = 'id') {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to the timestamp-based id.
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

/**
 * Validate and normalize a Python file name.
 * Returns { ok: true, name } or { ok: false, error }.
 */
export function normalizeFileName(raw) {
  const input = String(raw ?? '').trim().replace(/\s+/g, ' ');

  if (!input) {
    return { ok: false, error: 'نام فایل نمی‌تواند خالی باشد.' };
  }

  if (input.length > 80) {
    return { ok: false, error: 'نام فایل بیش از حد طولانی است.' };
  }

  if (/[\\/:*?"<>|\u0000-\u001f]/.test(input)) {
    return { ok: false, error: 'نام فایل نباید شامل این نویسه‌ها باشد: \\ / : * ? " < > |' };
  }

  if (input.startsWith('.')) {
    return { ok: false, error: 'نام فایل نباید با نقطه شروع شود.' };
  }

  if (input.endsWith('.')) {
    return { ok: false, error: 'نام فایل نباید با نقطه تمام شود.' };
  }

  let name = input;
  if (!name.toLowerCase().endsWith(FILE_EXTENSION)) {
    name += FILE_EXTENSION;
  } else {
    name = name.slice(0, -3) + FILE_EXTENSION;
  }

  if (name === FILE_EXTENSION) {
    return { ok: false, error: 'یک نام برای فایل بنویسید.' };
  }

  if (name.length > MAX_FILE_NAME_LENGTH) {
    return {
      ok: false,
      error: `نام فایل نباید بیشتر از ${faNum(MAX_FILE_NAME_LENGTH)} نویسه باشد.`,
    };
  }

  return { ok: true, name };
}

/** Compare file names the way a user expects: "Main.py" and "main.py" are the same. */
export function sameFileName(a, b) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function formatTime(ts) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleTimeString();
  }
}

export function formatDateTime(ts) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDuration(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  if (safe < 1000) {
    return `${faNum(Math.round(safe))} میلی‌ثانیه`;
  }
  return `${faNum((safe / 1000).toFixed(2))} ثانیه`;
}

export function formatBytes(count) {
  const n = Math.max(0, Number(count) || 0);
  if (n < 1024) return `${faNum(n)} بایت`;
  return `${faNum((n / 1024).toFixed(1))} کیلوبایت`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
