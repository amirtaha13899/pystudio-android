import { test, expect } from '@playwright/test';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

async function waitUntilReady(page) {
  const runButton = page.getByTestId('run-button');
  await expect(runButton).toBeEnabled({ timeout: 90_000 });
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');
}

async function boot(page) {
  await page.goto('/');
  await waitUntilReady(page);
}

/** Replace the whole editor document through the keyboard, like a user would. */
async function setCode(page, code) {
  const content = page.locator('.cm-content');
  await content.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  if (code) await page.keyboard.insertText(code);
}

async function clearTerminal(page) {
  await page.getByTestId('clear-button').click();
  await expect(page.locator('.terminal-empty')).toBeVisible();
}

/** Clear the terminal, run code and wait for completion. */
async function runCode(page, code, outcome = 'ok') {
  await clearTerminal(page);
  await setCode(page, code);
  await page.getByTestId('run-button').click();

  const selector = outcome === 'ok' ? '.log-ok' : '.log-error';
  await expect(page.locator(selector).last()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('run-button')).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');
}

function fileRow(page, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page
    .locator('.file-row')
    .filter({ has: page.locator('.file-name', { hasText: new RegExp(`^${escaped}$`) }) });
}

async function openFilesSheet(page) {
  await expect(page.locator('#filesOverlay')).toBeHidden();
  await page.getByTestId('file-button').click();
  await expect(page.locator('#filesOverlay')).toBeVisible();
}

async function openFileFromSheet(page, name) {
  await openFilesSheet(page);
  await fileRow(page, name).locator('[data-action="open"]').click();
  await expect(page.locator('#filesOverlay')).toBeHidden();
  await expect(page.locator('#fileName')).toHaveText(name);
}

function editorLines(page) {
  return page.locator('.cm-line').allTextContents();
}

test.beforeEach(async ({ page }) => {
  await boot(page);
});

/* -------------------------------------------------------------------------- */
/* Python execution                                                           */
/* -------------------------------------------------------------------------- */

test('runs the built-in beginner sample and shows real output', async ({ page }) => {
  await expect(page.locator('#fileName')).toHaveText('main.py');
  const initial = (await editorLines(page)).join('\n');
  expect(initial).toContain('def greet(person):');

  await page.getByTestId('run-button').click();

  const terminal = page.getByTestId('terminal-body');
  await expect(page.locator('.log-ok')).toContainText('اجرا با موفقیت انجام شد', { timeout: 30_000 });

  const text = await terminal.innerText();
  expect(text).toContain('Hello, Programmer! 1\nHello, Programmer! 2\nHello, Programmer! 3');
  expect(text).toContain('Sum: 15');
  expect(text).toContain('This is a big sum.');
  expect(text).not.toContain('This is a small sum.');
  expect(text).toContain('▶ main.py');

  await expect(page.getByTestId('terminal-status')).toContainText('آماده');
  await expect(page.getByTestId('terminal-status')).toContainText('Python');
});

test('executes print, expressions, variables, functions, loops, conditions and stdlib', async ({ page }) => {
  const terminal = page.getByTestId('terminal-body');

  await runCode(page, 'print("Hello World")');
  await expect(terminal).toContainText('Hello World');

  await runCode(page, '2 + 2');
  await expect(page.locator('.log-result')).toHaveText('4');

  await runCode(
    page,
    'a = 7\nb = 5\n\ndef multiply(x, y):\n    return x * y\n\nresult = multiply(a, b)\nprint("result:", result)'
  );
  await expect(terminal).toContainText('result: 35');

  await runCode(page, 'for i in range(3):\n    print(i)');
  const loopOutput = await page.locator('.log-stream').innerText();
  expect(loopOutput.trim()).toBe('0\n1\n2');

  await runCode(
    page,
    'def check(n):\n    if n > 0:\n        return "positive"\n    else:\n        return "negative"\n\nprint(check(4))\nprint(check(-3))'
  );
  const branchOutput = await page.locator('.log-stream').innerText();
  expect(branchOutput).toContain('positive\nnegative');

  await runCode(page, 'import math\nprint(math.factorial(5))\nprint(round(math.sqrt(81), 1))');
  await expect(terminal).toContainText('120');
  await expect(terminal).toContainText('9.0');

  // Each execution uses a fresh namespace, so old variables do not leak.
  await runCode(page, 'print("fresh")');
  await expect(terminal).toContainText('fresh');
  await runCode(page, 'print(result)', 'error');
  await expect(terminal).toContainText('NameError');
});

test('shows a Python traceback for runtime errors and SyntaxError for bad syntax', async ({ page }) => {
  const terminal = page.getByTestId('terminal-body');

  await runCode(page, 'print("before")\nvalue = 10 / 0', 'error');
  const runtimeText = await terminal.innerText();
  expect(runtimeText).toContain('before');
  expect(runtimeText).toContain('Traceback (most recent call last)');
  expect(runtimeText).toContain('ZeroDivisionError');
  expect(runtimeText).toContain('File "main.py", line 2');
  expect(runtimeText).toContain('اجرا با خطا متوقف شد');

  await runCode(page, 'def broken(:\n    pass', 'error');
  const syntaxText = await terminal.innerText();
  expect(syntaxText).toContain('SyntaxError');
  expect(syntaxText).toContain('main.py');
  expect(syntaxText).not.toContain('اجرا با موفقیت انجام شد');
});

test('keeps the UI responsive and restarts the runtime after stopping a long loop', async ({ page }) => {
  await clearTerminal(page);
  await setCode(page, 'while True:\n    pass');
  await page.getByTestId('run-button').click();

  await expect(page.locator('#runLabel')).toHaveText('توقف اجرا');
  await expect(page.getByTestId('run-button')).toBeEnabled();

  await page.getByTestId('run-button').click();

  await expect(page.locator('.log-info').last()).toContainText('متوقف شد');
  await expect(page.getByTestId('run-button')).toBeEnabled({ timeout: 90_000 });
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');
  await expect(page.getByTestId('terminal-status')).toContainText('آماده');

  // The restarted runtime must execute code again.
  await setCode(page, 'print("restarted")');
  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-ok').last()).toContainText('اجرا با موفقیت انجام شد', { timeout: 30_000 });
  await expect(page.getByTestId('terminal-body')).toContainText('restarted');
});

test('runs Python offline after the runtime is loaded and makes no external requests', async ({ page, context }) => {
  const externalRequests = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    const host = new URL(url).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') externalRequests.push(url);
  });

  await page.reload();
  await waitUntilReady(page);

  await clearTerminal(page);
  await setCode(page, 'print("offline ok")\nimport math\nprint(math.factorial(6))');
  await context.setOffline(true);

  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-ok')).toContainText('اجرا با موفقیت انجام شد', { timeout: 30_000 });
  const terminal = page.getByTestId('terminal-body');
  await expect(terminal).toContainText('offline ok');
  await expect(terminal).toContainText('720');

  await context.setOffline(false);
  expect(externalRequests).toEqual([]);
});

/* -------------------------------------------------------------------------- */
/* Editor features                                                            */
/* -------------------------------------------------------------------------- */

test('highlights keywords, strings, numbers, functions, comments and variables with different colors', async ({ page }) => {
  const tokenColors = await page.evaluate(() => {
    const map = {};
    document.querySelectorAll('.cm-line span').forEach((span) => {
      const text = span.textContent || '';
      if (!text) return;
      if (text in map) return;
      map[text] = getComputedStyle(span).color;
    });
    return map;
  });

  const keyword = tokenColors['def'];
  const string = tokenColors['"Programmer"'];
  const number = tokenColors['1'];
  const func = tokenColors['greet'];
  const variable = tokenColors['name'];
  const commentKey = Object.keys(tokenColors).find((token) => token.startsWith('#'));
  const comment = commentKey ? tokenColors[commentKey] : undefined;

  expect(keyword).toBe('rgb(197, 134, 255)'); // purple
  expect(string).toBe('rgb(255, 166, 87)'); // orange
  expect(number).toBe('rgb(250, 204, 21)'); // yellow
  expect(func).toBe('rgb(88, 166, 255)'); // blue
  expect(comment).toBe('rgb(111, 159, 120)'); // green
  expect(variable).toBe('rgb(165, 214, 255)'); // light cyan

  const distinct = new Set([keyword, string, number, func, comment, variable]);
  expect(distinct.size).toBe(6);

  const lineNumbers = await page.locator('.cm-lineNumbers .cm-gutterElement').allTextContents();
  expect(lineNumbers).toContain('1');
  expect(lineNumbers).toContain('7');
  expect(lineNumbers.length).toBeGreaterThanOrEqual(15);
});

test('auto-indents after Enter inside a Python block', async ({ page }) => {
  await setCode(page, 'def add(a, b):');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('return a + b');

  let lines = await editorLines(page);
  expect(lines[0]).toBe('def add(a, b):');
  expect(lines[1]).toBe('    return a + b');

  // Nested block: typing another block opener and pressing Enter adds a second level.
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('if True:');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('print(add(2, 3))');

  lines = await editorLines(page);
  expect(lines[2]).toBe('    if True:');
  expect(lines[3]).toBe('        print(add(2, 3))');
});

test('supports undo, redo, find, and adjustable font size that persists', async ({ page }) => {
  const content = page.locator('.cm-content');
  const sizeBefore = await content.evaluate((el) => getComputedStyle(el).fontSize);
  expect(sizeBefore).toBe('15px');

  await page.getByTestId('font-increase').click();
  await expect(page.locator('#fontSizeValue')).toHaveText('۱۶');
  expect(await content.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');

  await page.getByTestId('font-decrease').click();
  await page.getByTestId('font-decrease').click();
  await expect(page.locator('#fontSizeValue')).toHaveText('۱۴');
  expect(await content.evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');

  await setCode(page, 'total = 10');
  // Wait past CodeMirror's history grouping delay so the next edit is its own undo step.
  await page.waitForTimeout(700);
  await page.keyboard.insertText(' + 5');
  await expect(page.locator('.cm-line').first()).toHaveText('total = 10 + 5');
  await expect(page.getByTestId('undo-button')).toBeEnabled();
  await page.getByTestId('undo-button').click();
  await expect(page.locator('.cm-line').first()).toHaveText('total = 10');
  await expect(page.getByTestId('redo-button')).toBeEnabled();
  await page.getByTestId('redo-button').click();
  await expect(page.locator('.cm-line').first()).toHaveText('total = 10 + 5');

  await page.getByTestId('find-button').click();
  const search = page.locator('.cm-search input[name="search"]');
  await expect(search).toBeFocused();
  await search.fill('total');
  await search.press('Enter');
  await expect(page.locator('.cm-searchMatch').first()).toBeVisible();

  // Font size and editor content survive a restart (draft restore).
  await page.reload();
  await waitUntilReady(page);
  await expect(page.locator('#fontSizeValue')).toHaveText('۱۴');
  expect(await page.locator('.cm-content').evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  await expect(page.locator('.cm-line').first()).toHaveText('total = 10 + 5');
});

/* -------------------------------------------------------------------------- */
/* Terminal                                                                   */
/* -------------------------------------------------------------------------- */

test('terminal expands/collapses, keeps output across runs, and records history', async ({ page }) => {
  const toggle = page.getByTestId('terminal-toggle');
  const body = page.getByTestId('terminal-body');

  // Collapse and expand.
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(body).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(body).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(body).toBeVisible();

  // Two runs without clearing: both results stay in the terminal.
  await setCode(page, 'print("first output")');
  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-ok')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');

  await setCode(page, 'print("second output")');
  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-ok')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('#runLabel')).toHaveText('اجرای کد');
  await expect(page.locator('.log-meta')).toHaveCount(2);

  const preserved = await body.innerText();
  expect(preserved).toContain('first output');
  expect(preserved).toContain('second output');

  // A failing run adds the traceback and a failure status.
  await clearTerminal(page);
  await setCode(page, 'print("about to fail")\nraise ValueError("bad value")');
  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-error').last()).toContainText('اجرا با خطا متوقف شد', { timeout: 30_000 });
  const failed = await body.innerText();
  expect(failed).toContain('about to fail');
  expect(failed).toContain('ValueError: bad value');

  // Execution history lists all three runs, newest first.
  await page.getByTestId('history-button').click();
  await expect(page.locator('#historyOverlay')).toBeVisible();
  const items = page.locator('.history-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toHaveAttribute('data-state', 'error');
  await expect(items.nth(1)).toHaveAttribute('data-state', 'ok');
  await expect(items.nth(2)).toHaveAttribute('data-state', 'ok');
  await expect(items.nth(0)).toContainText('ValueError');
  await page.locator('#historyOverlay .sheet-close').click();
  await expect(page.locator('#historyOverlay')).toBeHidden();

  // Reload: terminal output and the unsaved draft both come back.
  await page.reload();
  await waitUntilReady(page);
  await expect(page.getByTestId('terminal-body')).toContainText('ValueError: bad value');
  await expect(page.locator('.cm-line').nth(1)).toHaveText('raise ValueError("bad value")');
  await expect(page.locator('#dirtyDot')).toBeVisible();

  // Clear only removes terminal output; history stays until cleared explicitly.
  await clearTerminal(page);
  await expect(page.locator('.log-error')).toHaveCount(0);
  await page.getByTestId('history-button').click();
  await expect(page.locator('.history-item')).toHaveCount(3);
  await page.getByTestId('clear-history-button').click();
  await expect(page.locator('.history-item')).toHaveCount(0);
  await expect(page.locator('.history-empty')).toContainText('هنوز اجرایی ثبت نشده است');
  await page.locator('#historyOverlay .sheet-close').click();
  await expect(page.locator('.terminal-empty')).toBeVisible();
});

/* -------------------------------------------------------------------------- */
/* Files                                                                      */
/* -------------------------------------------------------------------------- */

test('creates, saves, opens, renames, deletes and remembers Python files', async ({ page }) => {
  // Create a new file without typing the .py extension.
  await openFilesSheet(page);
  await expect(page.locator('.file-row')).toHaveCount(1);
  await page.getByTestId('new-file-button').click();
  await expect(page.locator('#dialogOverlay')).toBeVisible();
  await expect(page.locator('#dialogInput')).toHaveValue('program.py');
  await page.locator('#dialogInput').fill('notes');
  await page.locator('#dialogConfirm').click();

  await expect(page.locator('#dialogOverlay')).toBeHidden();
  await expect(page.locator('#filesOverlay')).toBeHidden();
  await expect(page.locator('#fileName')).toHaveText('notes.py');
  await expect(page.locator('#dirtyDot')).toBeHidden();

  // Write and save.
  await setCode(page, 'print("saved note")');
  await expect(page.locator('#dirtyDot')).toBeVisible();
  await page.getByTestId('save-button').click();
  await expect(page.locator('#dirtyDot')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('فایل ذخیره شد.');

  // Open the sample, then reopen the saved file.
  await openFileFromSheet(page, 'main.py');
  expect((await editorLines(page)).join('\n')).toContain('def greet(person):');
  await openFileFromSheet(page, 'notes.py');
  expect((await editorLines(page))[0]).toBe('print("saved note")');

  // Recent files list puts the most recently opened file first.
  await openFilesSheet(page);
  const recentNames = await page.locator('.recent-chip .recent-name').allTextContents();
  expect(recentNames[0]).toBe('notes.py');
  expect(recentNames).toContain('main.py');
  await expect(page.locator('.file-row')).toHaveCount(2);

  // Rename the current file; the header updates.
  await fileRow(page, 'notes.py').locator('[data-action="rename"]').click();
  await expect(page.locator('#dialogOverlay')).toBeVisible();
  await page.locator('#dialogInput').fill('hello');
  await page.locator('#dialogConfirm').click();
  await expect(page.locator('#dialogOverlay')).toBeHidden();
  await expect(page.locator('#fileName')).toHaveText('hello.py');
  await expect(fileRow(page, 'hello.py')).toBeVisible();
  await expect(fileRow(page, 'notes.py')).toHaveCount(0);

  // Invalid and duplicate names show a clear error and keep the dialog open.
  await page.getByTestId('new-file-button').click();
  await page.locator('#dialogInput').fill('bad/name');
  await page.locator('#dialogConfirm').click();
  await expect(page.locator('#dialogError')).toBeVisible();
  await expect(page.locator('#dialogError')).toContainText('نویسه');
  await page.locator('#dialogInput').fill('HELLO.py');
  await page.locator('#dialogConfirm').click();
  await expect(page.locator('#dialogError')).toContainText('وجود دارد');
  await page.locator('#dialogCancel').click();
  await expect(page.locator('#dialogOverlay')).toBeHidden();

  // Delete the non-current sample file.
  await fileRow(page, 'main.py').locator('[data-action="delete"]').click();
  await expect(page.locator('#dialogOverlay')).toBeVisible();
  await page.locator('#dialogConfirm').click();
  await expect(page.locator('#dialogOverlay')).toBeHidden();
  await expect(fileRow(page, 'main.py')).toHaveCount(0);
  await expect(page.locator('.file-row')).toHaveCount(1);
  await expect(page.locator('#fileCount')).toHaveText('۱');
  await expect(page.locator('#fileName')).toHaveText('hello.py');

  // The last remaining file cannot be deleted.
  await fileRow(page, 'hello.py').locator('[data-action="delete"]').click();
  await expect(page.locator('#dialogOverlay')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('حداقل یک فایل باید باقی بماند.');
  await expect(page.locator('.file-row')).toHaveCount(1);
  await page.locator('#filesOverlay .sheet-close').click();
  await expect(page.locator('#filesOverlay')).toBeHidden();

  // Everything survives an app restart.
  await page.reload();
  await waitUntilReady(page);
  await expect(page.locator('#fileName')).toHaveText('hello.py');
  expect((await editorLines(page))[0]).toBe('print("saved note")');
  await openFilesSheet(page);
  await expect(page.locator('.file-row')).toHaveCount(1);
  await expect(page.locator('.recent-chip .recent-name')).toHaveText('hello.py');
});

test('auto-saves unsaved edits when switching to another file', async ({ page }) => {
  await openFileFromSheet(page, 'main.py'); // no-op on the current file, closes the sheet
  await openFilesSheet(page);
  await page.getByTestId('new-file-button').click();
  await page.locator('#dialogInput').fill('scratch');
  await page.locator('#dialogConfirm').click();
  await expect(page.locator('#fileName')).toHaveText('scratch.py');

  await setCode(page, 'draft_value = 99\nprint(draft_value)');
  await expect(page.locator('#dirtyDot')).toBeVisible();

  await openFileFromSheet(page, 'main.py');
  await expect(page.locator('#dirtyDot')).toBeHidden();
  await openFileFromSheet(page, 'scratch.py');

  const lines = await editorLines(page);
  expect(lines[0]).toBe('draft_value = 99');
  expect(lines[1]).toBe('print(draft_value)');
  await expect(page.locator('#dirtyDot')).toBeHidden();

  await page.getByTestId('run-button').click();
  await expect(page.locator('.log-ok')).toContainText('اجرا با موفقیت انجام شد', { timeout: 30_000 });
  await expect(page.getByTestId('terminal-body')).toContainText('99');
});

/* -------------------------------------------------------------------------- */
/* Layout, rotation and small screens                                         */
/* -------------------------------------------------------------------------- */

test('fits portrait phones, rotation and a keyboard-sized viewport without hiding Run', async ({ page }) => {
  const runButton = page.getByTestId('run-button');
  const editor = page.locator('.editor-area');

  for (const size of [
    { width: 320, height: 640 },
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
  ]) {
    await page.setViewportSize(size);
    await expect(runButton).toBeInViewport();
    const layout = await page.evaluate(() => {
      const button = document.querySelector('[data-testid="run-button"]').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        buttonLeft: button.left,
        buttonRight: button.right,
        buttonBottom: button.bottom,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      };
    });
    expect(layout.overflow).toBeLessThanOrEqual(1);
    expect(layout.buttonLeft).toBeGreaterThanOrEqual(0);
    expect(layout.buttonRight).toBeLessThanOrEqual(layout.viewportWidth + 1);
    expect(layout.buttonBottom).toBeLessThanOrEqual(layout.viewportHeight + 1);
    await expect(editor).toBeVisible();
  }

  // Landscape / rotation.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(runButton).toBeInViewport();
  await expect(page.getByTestId('file-button')).toBeInViewport();
  await expect(page.locator('.cm-content')).toBeVisible();

  // Simulate the Android keyboard: portrait, focus the editor, shrink the viewport.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('.cm-content').click();
  await expect(page.getByTestId('terminal-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 360, height: 420 });

  await expect(runButton).toBeInViewport();
  const boxes = await page.evaluate(() => {
    const editorBox = document.querySelector('.editor-area').getBoundingClientRect();
    const runBox = document.querySelector('[data-testid="run-button"]').getBoundingClientRect();
    return { editorHeight: editorBox.height, editorBottom: editorBox.bottom, runTop: runBox.top };
  });
  expect(boxes.editorHeight).toBeGreaterThan(90);
  expect(boxes.runTop).toBeGreaterThanOrEqual(boxes.editorBottom - 1);
});
