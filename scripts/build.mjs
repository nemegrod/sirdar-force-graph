/*
 * Builds the package into `dist/`: one JavaScript file, declaration and source
 * map for each source file, and the style sheet. With `--watch` it goes on
 * building after each change.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, watch } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'src');
const dist = join(root, 'dist');
const watching = process.argv.includes('--watch');

const copySheet = () =>
  copyFileSync(join(source, 'style.css'), join(dist, 'style.css'));

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
copySheet();

const compiler = spawn(
  process.execPath,
  [
    createRequire(import.meta.url).resolve('typescript/bin/tsc'),
    '-p',
    'tsconfig.build.json',
    ...(watching ? ['--watch', '--preserveWatchOutput'] : []),
  ],
  { cwd: root, stdio: 'inherit' },
);
compiler.on('exit', (code) => process.exit(code ?? 1));

if (watching) {
  // Whoever ends this script ends the compiler as well.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => compiler.kill());
  }
  // The folder and not the file, which some editors replace when they save.
  watch(source, (_, name) => {
    if (name !== 'style.css') return;
    try {
      copySheet();
    } catch {
      // Away for the moment of being replaced; the next event finds it.
    }
  });
}
