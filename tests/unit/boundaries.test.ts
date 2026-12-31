import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { forbiddenWords } from '../../scripts/forbidden-words.mjs';

type Source = { path: string; text: string };

const root = fileURLToPath(new URL('../../', import.meta.url));

const files: Source[] = readdirSync(join(root, 'src'), {
  recursive: true,
  withFileTypes: true,
})
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const file = join(entry.parentPath, entry.name);
    return {
      path: relative(root, file).split(sep).join('/'),
      text: readFileSync(file, 'utf8'),
    };
  });
const sheet = files.filter(({ path }) => path.endsWith('.css'));
const sources = files.filter(({ path }) => /\.tsx?$/.test(path));

const BASICS = /^src\/core\/(types|texts|settings|cut-label|slider-steps)\.js$/;
const DATA = /^src\/core\/data\//;
const VIEW = /^src\/core\/view\//;
const STAGE = /^src\/core\/stage\//;
const SHELL = /^src\/core\/shell\//;
const REACT = /^react(-dom)?(\/|$)/;

/** What each module may import; whatever is not named is forbidden. */
const TABLE: readonly (readonly [
  module: RegExp,
  allowed: readonly RegExp[],
])[] = [
  [/^src\/core\/(types|texts|settings|cut-label|slider-steps)\.ts$/, [BASICS]],
  [DATA, [BASICS, DATA]],
  [VIEW, [BASICS, DATA, VIEW]],
  [STAGE, [BASICS, DATA, VIEW, STAGE, /^d3-(drag|force|selection|zoom)$/]],
  [SHELL, [BASICS, DATA, VIEW, STAGE, SHELL]],
  [/^src\/core\/(index|store|mode|create-force-graph)\.ts$/, [/^src\/core\//]],
  [
    /^src\/react\//,
    [
      /^src\/react\//,
      /^src\/core\/(index|types|texts|cut-label|slider-steps|data\/forms)\.js$/,
      REACT,
    ],
  ],
  [
    /^src\/3d\//,
    [
      /^src\/3d\//,
      BASICS,
      DATA,
      VIEW,
      STAGE,
      /^three(\/|$)/,
      /^d3-(force-3d|selection)$/,
    ],
  ],
];

/** Every import of a module, with the file it names resolved from the root. */
function imports({ path, text }: Source): { target: string; late: boolean }[] {
  const specifier = /(?:\bfrom\s*|\bimport\s*(\(\s*)?)['"`]([^'"`]+)['"`]/g;
  return [...text.matchAll(specifier)].map(([, call, target = '']) => ({
    target: target.startsWith('.')
      ? posix.join(posix.dirname(path), target)
      : target,
    late: call !== undefined,
  }));
}

function importBreaches(source: Source): string[] {
  const rows = TABLE.filter(([module]) => module.test(source.path));
  if (rows.length !== 1) return [`${source.path}: in no module`];
  const allowed = rows[0]![1];
  return imports(source)
    .filter(
      ({ target, late }) => late || !allowed.some((rule) => rule.test(target)),
    )
    .map(({ target }) => `${source.path}: ${target}`);
}

const wordBreaches = ({ path, text }: Source): string[] =>
  forbiddenWords(text).map((word) => `${path}: ${word}`);

/** The selectors that do not begin with a class of the package. */
function selectorBreaches({ text }: Source): string[] {
  let plain = text.replace(/\/\*[\s\S]*?\*\//g, '');
  // A selector kept without weight is judged by what it holds.
  plain = plain.replace(/:where\((\.sfg[^()]*)\)/g, '$1');
  // What stands in brackets only narrows the selector before it.
  while (/\([^()]*\)/.test(plain)) plain = plain.replace(/\([^()]*\)/g, '');
  return [...plain.matchAll(/([^{};]+)\{/g)]
    .map(([, selectors = '']) => selectors.trim())
    .filter((selectors) => !selectors.startsWith('@'))
    .flatMap((selectors) => selectors.split(','))
    .map((selector) => selector.trim())
    .filter((selector) => !/^\.sfg(-[\w-]+)?(?![\w-])/.test(selector));
}

describe('the source', () => {
  it('is read', () => {
    const paths = files.map(({ path }) => path);
    expect(paths).toContain('src/core/index.ts');
    expect(paths).toContain('src/style.css');
  });

  it('imports by the table only, and nothing late', () => {
    expect(sources.flatMap(importBreaches)).toEqual([]);
  });

  it('takes one thing from the forms of nodes into the component', () => {
    const taken = sources
      .filter(({ path }) => path.startsWith('src/react/'))
      .flatMap(({ text }) => [
        ...text.matchAll(
          /\bimport\s+([^;]*?)\s+from\s+'[^']*data\/forms\.js'/g,
        ),
      ])
      .map(([, names]) => names);
    expect(taken).toEqual(['{ showsColour }']);
  });

  it('has relative imports that end in .js', () => {
    const relative = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/from\s*'(\.[^']*)'/g)]
        .filter(([, target = '']) => !target.endsWith('.js'))
        .map(([, target]) => `${path}: ${target}`),
    );
    expect(relative).toEqual([]);
  });

  it('runs no text, makes no request, stores nothing and stays neutral', () => {
    expect(files.flatMap(wordBreaches)).toEqual([]);
  });

  it('styles nothing but its own classes', () => {
    expect(sheet.flatMap(selectorBreaches)).toEqual([]);
  });
});

describe('a breach is found', () => {
  it.each([
    ['src/core/types.ts', "import type { A } from './store.js';"],
    ['src/core/data/a.ts', "import type { A } from '../view/types.js';"],
    ['src/core/view/a.ts', "import { select } from 'd3-selection';"],
    ['src/core/view/a.ts', "import '../stage/camera.js';"],
    ['src/core/stage/a.ts', "import '../store.js';"],
    ['src/core/shell/a.ts', "import { zoom } from 'd3-zoom';"],
    ['src/core/store.ts', "import { useState } from 'react';"],
    ['src/core/mode.ts', "await import('./stage/camera.js');"],
    ['src/core/mode.ts', "import type { A } from '../3d/index.js';"],
    ['src/react/parts/a.tsx', "import '../../core/store.js';"],
    ['src/react/parts/a.tsx', "import '../../core/data/graph.js';"],
    ['src/react/a.tsx', "import 'three';"],
    ['src/3d/a.ts', "import '../core/mode.js';"],
    ['src/3d/a.ts', "export * from 'react';"],
    ['src/other/a.ts', ''],
  ])('in the imports of %s: %s', (path, text) => {
    expect(importBreaches({ path, text })).toHaveLength(1);
  });

  it.each([
    'element.innerHTML = text;',
    "new Function('return 1')",
    'eval(text)',
    'new Worker(url)',
    "fetch('./x')",
    'document.cookie',
    "document.createElement('style')",
    "element.setAttribute('style', text)",
    "selection.attr('style', text)",
    'const ontology = 1;',
    '// as in RDF',
  ])('in the words of %s', (text) => {
    expect(wordBreaches({ path: 'a.ts', text })).toHaveLength(1);
  });

  it.each([
    ':root { color: red }',
    'svg { color: red }',
    '.sfgx { color: red }',
    '.sfg-node, .node { color: red }',
    '@media print { button { color: red } }',
  ])('in the sheet: %s', (text) => {
    expect(selectorBreaches({ path: 'a.css', text })).toHaveLength(1);
  });
});
