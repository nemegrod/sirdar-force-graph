import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** The files of the core that every module may use. */
const BASICS = '(types|texts|settings|cut-label|slider-steps)\\.js$';

/**
 * What the modules of `src/` may import, as the beginning of a regular
 * expression over the text of the import. Whatever is not named is forbidden.
 * `tests/unit/boundaries.test.ts` checks the same table against the files.
 * @type {{ files: string[], ignores?: string[], allowed: string[] }[]}
 */
const BOUNDARIES = [
  {
    files: ['src/core/{types,texts,settings,cut-label,slider-steps}.ts'],
    allowed: [`\\./${BASICS}`],
  },
  {
    files: ['src/core/data/**'],
    allowed: ['\\./[^/]+$', `\\.\\./${BASICS}`],
  },
  {
    files: ['src/core/view/**'],
    allowed: ['\\./[^/]+$', `\\.\\./${BASICS}`, '\\.\\./data/'],
  },
  {
    files: ['src/core/stage/**'],
    allowed: [
      '\\./[^/]+$',
      `\\.\\./${BASICS}`,
      '\\.\\./(data|view)/',
      'd3-(drag|force|selection|zoom)$',
    ],
  },
  {
    files: ['src/core/shell/**'],
    allowed: ['\\./[^/]+$', `\\.\\./${BASICS}`, '\\.\\./(data|view|stage)/'],
  },
  {
    files: ['src/core/{index,store,mode,create-force-graph}.ts'],
    allowed: ['\\./'],
  },
  {
    files: ['src/react/*'],
    allowed: [
      '\\./',
      '\\.\\./core/(index|types|texts|cut-label|slider-steps)\\.js$',
      'react(-dom)?(/|$)',
    ],
  },
  {
    files: ['src/react/*/**'],
    allowed: [
      '\\./',
      '\\.\\./(?!\\.\\./|core/|3d/)',
      '\\.\\./\\.\\./core/(index|types|texts|cut-label|slider-steps|data/forms)\\.js$',
      'react(-dom)?(/|$)',
    ],
  },
  {
    files: ['src/3d/**'],
    allowed: [
      '\\./[^/]+$',
      `\\.\\./core/${BASICS}`,
      '\\.\\./core/(data|view|stage)/',
      'three(/|$)',
      'd3-(force-3d|selection)$',
    ],
  },
  {
    files: ['examples/sirdarstore/**'],
    ignores: ['examples/sirdarstore/vite.config.ts'],
    allowed: [
      '\\./',
      'sirdar-force-graph(/react|/3d|/style\\.css)?$',
      'react(-dom)?(/|$)',
    ],
  },
];

export default defineConfig([
  // The dotted folder and `docs` hold no code of the package.
  globalIgnores(['.claude/', 'dist/', 'docs/', 'examples/*/dist/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    // The compiler reports unknown names, in JavaScript files as well.
    rules: { 'no-undef': 'off' },
  },
  {
    files: ['src/**'],
    rules: {
      // The application imports the 3D entry, and nothing here does it for it.
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'Use a static import.' },
      ],
    },
  },
  ...BOUNDARIES.map(({ files, ignores = [], allowed }) => ({
    files,
    ignores,
    /** @type {import('eslint').Linter.RulesRecord} */
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?!${allowed.join('|')})`,
              message: 'This module may not import it.',
            },
          ],
        },
      ],
    },
  })),
  {
    // Pure: nothing of the page. `colour.ts` asks the browser what a colour is,
    // and `address.ts` where the page is.
    files: ['src/core/data/**', 'src/core/view/**'],
    ignores: ['src/core/data/{address,colour}.ts'],
    // The rule follows only the global objects that are declared.
    languageOptions: { globals: { window: 'readonly', self: 'readonly' } },
    rules: {
      'no-restricted-globals': [
        'error',
        {
          globals: [
            'window',
            'self',
            'document',
            'navigator',
            'location',
            'history',
            'screen',
            'getComputedStyle',
            'matchMedia',
            'requestAnimationFrame',
            'cancelAnimationFrame',
            'setTimeout',
            'setInterval',
            'queueMicrotask',
            'performance',
            'ResizeObserver',
            'fetch',
            'localStorage',
            'sessionStorage',
            'indexedDB',
          ],
          checkGlobalObject: true,
        },
      ],
    },
  },
]);
