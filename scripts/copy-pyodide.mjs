import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, 'node_modules', 'pyodide');
const targetDir = join(root, 'public', 'pyodide');

// Only the minimal runtime is needed for fully offline execution.
const FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

if (!existsSync(sourceDir)) {
  console.error('Pyodide is not installed. Run "npm install" first.');
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });

let copied = 0;
for (const file of FILES) {
  const source = join(sourceDir, file);
  const target = join(targetDir, file);
  if (!existsSync(source)) {
    console.error(`Missing Pyodide runtime file: ${file}`);
    process.exit(1);
  }
  const needsCopy = !existsSync(target) || statSync(source).size !== statSync(target).size;
  if (needsCopy) {
    copyFileSync(source, target);
    copied += 1;
  }
}

const totalBytes = FILES.reduce((sum, file) => sum + statSync(join(targetDir, file)).size, 0);
console.log(
  `Pyodide runtime ready in public/pyodide (${(totalBytes / 1024 / 1024).toFixed(2)} MiB, ${copied} file(s) updated).`
);
