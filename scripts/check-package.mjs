/*
 * Checks what would be packed: its files, imports, words, declarations and
 * weight. It needs a build, ends with 1 at the first check that fails, and
 * sends nothing to the registry.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';
import { build } from 'vite';
import { forbiddenWords } from './forbidden-words.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const NAME = 'sirdar-force-graph';

/** Bytes with gzip. */
const LIMITS = {
  'main-and-react': 100_000,
  'with-svg-shape': 100_000,
  'three-d': 200_000,
};

/** @param {string} file */
const short = (file) => relative(root, file).split(sep).join('/');

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  throw new Error(message);
}

function files() {
  // In a shell, where npm is a script and no program of its own.
  const answer = execFileSync(
    'npm pack --dry-run --json --ignore-scripts --offline --no-update-notifier',
    { cwd: root, encoding: 'utf8', shell: true },
  );
  /** @type {{ files: { path: string }[] }[]} */
  const [packed] = JSON.parse(answer);
  const paths = packed?.files.map(({ path }) => path) ?? [];
  const beside = [
    'package.json',
    'README.md',
    'CHANGELOG.md',
    'LICENSE',
    'NOTICE',
    'THIRD-PARTY-NOTICES.md',
  ];
  const built = /^dist\/((core|react|3d)\/.+\.(js|js\.map|d\.ts)|style\.css)$/;
  for (const path of paths) {
    if (!beside.includes(path) && !built.test(path)) {
      fail(`${path} does not belong in the package`);
    }
  }
  const entries = ['core', 'react', '3d'].flatMap((entry) => [
    `dist/${entry}/index.js`,
    `dist/${entry}/index.d.ts`,
  ]);
  for (const path of [...beside, ...entries, 'dist/style.css']) {
    if (!paths.includes(path)) fail(`${path} is missing`);
  }
  return `${paths.length} files`;
}

function names() {
  const script = `
    await import('${NAME}');
    await import('${NAME}/react');
    for (const name of ['3d', 'style.css']) {
      console.log(import.meta.resolve('${NAME}/' + name));
    }`;
  const answer = execFileSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { cwd: root, encoding: 'utf8' },
  );
  for (const url of answer.trim().split('\n')) {
    const file = fileURLToPath(url);
    if (!existsSync(file)) fail(`${short(file)} is missing`);
  }
  return 'all four names resolve';
}

/**
 * The files that an entry reaches, itself included, and what it imports by name.
 *
 * @param {string} entry
 * @param {string} ending `js`, or `d.ts` for the declarations
 */
function reached(entry, ending) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {{ file: string, name: string }[]} */
  const imports = [];
  const waiting = [join(dist, entry, `index.${ending}`)];
  for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const found = readFileSync(file, 'utf8').matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
    );
    for (const [, name = ''] of found) {
      if (name.startsWith('.')) {
        waiting.push(join(dirname(file), name).replace(/js$/, ending));
      } else {
        imports.push({ file, name });
      }
    }
  }
  return { files: [...seen], imports };
}

function imports() {
  const late = join(dist, '3d') + sep;
  for (const entry of ['core', 'react']) {
    const { files: all, imports: given } = reached(entry, 'js');
    const inside = all.find((file) => file.startsWith(late));
    if (inside !== undefined) fail(`${entry} reaches ${short(inside)}`);
    const never =
      entry === 'core'
        ? /^(three|d3-force-3d|react|react-dom)(\/|$)/
        : /^(three|d3-force-3d)(\/|$)/;
    for (const { file, name } of given) {
      if (never.test(name)) fail(`${short(file)} imports ${name}`);
    }
  }
  // Their types would be dependencies of every application.
  for (const entry of ['core', 'react', '3d']) {
    for (const { file, name } of reached(entry, 'd.ts').imports) {
      if (/^(three|d3-)/.test(name)) fail(`${short(file)} names ${name}`);
    }
  }
  return 'the entries are apart';
}

function words() {
  const all = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  for (const file of all) {
    const [word] = forbiddenWords(readFileSync(file, 'utf8'));
    if (word !== undefined) fail(`${short(file)} has ${word}`);
  }
  return `${all.length} files read`;
}

function declarations() {
  const sample = join(root, 'tests/types/agreed-sample.tsx');
  const program = ts.createProgram([sample], {
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    jsx: ts.JsxEmit.ReactJSX,
    types: [],
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: false,
    noEmit: true,
  });
  const own = program
    .getSourceFiles()
    .filter(({ fileName }) => !short(fileName).includes('node_modules/'));
  for (const entry of ['core', 'react', '3d']) {
    const path = `dist/${entry}/index.d.ts`;
    if (!own.some(({ fileName }) => short(fileName) === path)) {
      fail(`${path} is not what the sample is checked against`);
    }
  }
  // Of the sample and the package; the declarations of others are theirs.
  const [found] = [
    ...program.getOptionsDiagnostics(),
    ...own.flatMap((file) => ts.getPreEmitDiagnostics(program, file)),
  ];
  if (found !== undefined) {
    const file = found.file === undefined ? '' : short(found.file.fileName);
    fail(`${file}: ${ts.flattenDiagnosticMessageText(found.messageText, ' ')}`);
  }
  return `${own.length} files agree`;
}

/** @param {keyof typeof LIMITS} name */
async function weightOf(name) {
  const result = await build({
    configFile: false,
    root,
    logLevel: 'error',
    resolve: {
      alias: [
        { find: /^sirdar-force-graph$/, replacement: `${dist}/core/index.js` },
        {
          find: /^sirdar-force-graph\/(react|3d)$/,
          replacement: `${dist}/$1/index.js`,
        },
      ],
    },
    build: {
      write: false,
      modulePreload: false,
      // The size is looked at here.
      chunkSizeWarningLimit: Infinity,
      rollupOptions: {
        input: join(root, `scripts/size/${name}.js`),
        external: /^react(-dom)?(\/|$)/,
      },
    },
  });
  if (!('output' in result))
    return fail(`scripts/size/${name}.js is not built`);
  // It stands in the warnings of the helper and nowhere else in the core.
  if (
    name === 'main-and-react' &&
    result.output.some(
      (file) => file.type === 'chunk' && file.code.includes('svgShape'),
    )
  ) {
    fail(`scripts/size/${name}.js: svgShape is not left out of the build`);
  }
  const bytes = result.output
    .map((file) => (file.type === 'chunk' ? gzipSync(file.code).length : 0))
    .reduce((sum, size) => sum + size, 0);
  const text = `${name} ${(bytes / 1000).toFixed(1)} kB of ${LIMITS[name] / 1000} kB`;
  if (bytes > LIMITS[name]) fail(`scripts/size/${name}.js: ${text}`);
  return text;
}

const weights = async () =>
  `${await weightOf('main-and-react')}, ${await weightOf('with-svg-shape')}, ${await weightOf('three-d')} (gzip)`;

/** @type {[string, () => string | Promise<string>][]} */
const checks = [
  ['files', files],
  ['names', names],
  ['imports', imports],
  ['words', words],
  ['declarations', declarations],
  ['weight', weights],
];

for (const [name, check] of checks) {
  try {
    console.log(`${name}: ${await check()}`);
  } catch (error) {
    console.error(
      `${name} failed: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  }
}
