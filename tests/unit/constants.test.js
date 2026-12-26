import { describe, expect, it } from 'vitest';
import { clamp, faNum, formatBytes, formatDuration, normalizeFileName, sameFileName } from '../../src/constants.js';

describe('normalizeFileName', () => {
  it('adds the .py extension automatically', () => {
    expect(normalizeFileName('hello')).toEqual({ ok: true, name: 'hello.py' });
    expect(normalizeFileName('  my  script ')).toEqual({ ok: true, name: 'my script.py' });
    expect(normalizeFileName('script.PY')).toEqual({ ok: true, name: 'script.py' });
  });

  it('supports Persian file names', () => {
    expect(normalizeFileName('تمرین اول')).toEqual({ ok: true, name: 'تمرین اول.py' });
  });

  it('rejects empty, unsafe and overly long names', () => {
    expect(normalizeFileName('').ok).toBe(false);
    expect(normalizeFileName('   ').ok).toBe(false);
    expect(normalizeFileName('a/b').ok).toBe(false);
    expect(normalizeFileName('a\\b').ok).toBe(false);
    expect(normalizeFileName('a:b').ok).toBe(false);
    expect(normalizeFileName('.env').ok).toBe(false);
    expect(normalizeFileName('name.').ok).toBe(false);
    expect(normalizeFileName('x'.repeat(60)).ok).toBe(false);
    expect(normalizeFileName('.py').ok).toBe(false);
  });
});

describe('formatting helpers', () => {
  it('compares file names without case sensitivity', () => {
    expect(sameFileName('Main.py', 'main.PY')).toBe(true);
    expect(sameFileName('main.py', 'main2.py')).toBe(false);
  });

  it('formats numbers, durations and sizes with Persian digits', () => {
    expect(faNum(123)).toBe('۱۲۳');
    expect(faNum(1.5)).toBe('۱٫۵');
    expect(formatDuration(12)).toBe('۱۲ میلی‌ثانیه');
    expect(formatDuration(1250)).toBe('۱٫۲۵ ثانیه');
    expect(formatBytes(512)).toBe('۵۱۲ بایت');
    expect(formatBytes(2048)).toBe('۲٫۰ کیلوبایت');
  });

  it('clamps values to a range', () => {
    expect(clamp(5, 1, 10)).toBe(5);
    expect(clamp(-1, 1, 10)).toBe(1);
    expect(clamp(99, 1, 10)).toBe(10);
  });
});
