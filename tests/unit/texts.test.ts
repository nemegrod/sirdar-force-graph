import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveSettings } from '../../src/core/settings.js';
import { DEFAULT_TEXTS } from '../../src/core/texts.js';
import type { GraphSettings, NodeAction } from '../../src/core/index.js';

const textsOf = (texts: object) =>
  resolveSettings({ texts: texts as GraphSettings['texts'] }).texts;

const ALL: NodeAction[] = ['focus', 'expand', 'collapse', 'hide', 'remove'];

describe('the texts', () => {
  it('each have an English default', () => {
    for (const [key, text] of Object.entries(DEFAULT_TEXTS)) {
      const said: unknown =
        typeof text === 'function'
          ? (text as (...values: unknown[]) => unknown)(
              key.startsWith('keys') ? ALL : 2,
              3,
              4,
              5,
            )
          : text;
      if (Array.isArray(said)) expect(said, key).toHaveLength(3);
      else expect(String(said).trim(), key).not.toBe('');
      expect(String(said), key).not.toMatch(/undefined|\[object/);
    }
  });

  it('are replaced one by one, those of another kind left out', () => {
    const texts = textsOf({
      focus: 'Fokusera',
      hiddenCount: (count: number) => `${count} dolda`,
      hide: 7,
      removedCount: 'removed',
      gestures: ['a', 1],
      unknown: 'x',
      constructor: 'x',
    });
    expect(texts.focus).toBe('Fokusera');
    expect(texts.hiddenCount(3)).toBe('3 dolda');
    expect(texts).toEqual({
      ...DEFAULT_TEXTS,
      focus: 'Fokusera',
      hiddenCount: texts.hiddenCount,
    });
  });

  it('name the 3D graph after the graph, unless it has a name', () => {
    expect(DEFAULT_TEXTS.graphName3D).toBe('Graph, 3D');
    expect(textsOf({ graphName: 'Tools' }).graphName3D).toBe('Tools, 3D');
    const own = textsOf({ graphName: 'Tools', graphName3D: 'Solid tools' });
    expect(own.graphName3D).toBe('Solid tools');
  });

  it('describe the keys that work', () => {
    expect(DEFAULT_TEXTS.keys(ALL, true)).toBe(
      'Arrow keys move to the nearest node in that direction, Enter selects ' +
        'it, the menu key or Shift+F10 opens its menu, F focuses on it, E ' +
        'adds its neighbours to the view, C hides the neighbours that link to ' +
        'nothing else, H hides it, Delete or Backspace removes it, M picks up ' +
        'the node, then the arrow keys move it, Enter drops and pins it and ' +
        'Escape puts it back, R unpins it, Shift with an arrow key pans, plus ' +
        'and minus zoom, 0 fits the graph, Escape clears the highlight, else ' +
        'shows the full graph, else clears the selection.',
    );
    for (const keys of [DEFAULT_TEXTS.keys, DEFAULT_TEXTS.keys3D]) {
      expect(keys(ALL, true)).toContain('H hides it');
      const some = keys(['focus'], true);
      expect(some).toContain('F focuses on it');
      expect(some).not.toMatch(/H hides|C hides|E adds|removes/);
      // By the menu alone, whatever the actions are.
      expect(keys([], true)).toContain('opens its menu');
      expect(keys(ALL, false)).not.toContain('opens its menu');
    }
  });

  it('form the plural', () => {
    const { linkCount, neighboursAwayNotice, selectionFullNotice } =
      DEFAULT_TEXTS;
    expect([0, 1, 2].map(linkCount)).toEqual(['No links', '1 link', '2 links']);
    expect(neighboursAwayNotice(1)).toContain('1 neighbour is not');
    expect(neighboursAwayNotice(2)).toContain('2 neighbours are not');
    expect(selectionFullNotice(1)).toBe('At most 1 node can be selected');
    expect(selectionFullNotice(5)).toBe('At most 5 nodes can be selected');
  });
});

describe('the parts', () => {
  it('write no text of their own', () => {
    const folder = new URL('../../src/react/parts/', import.meta.url);
    const found = readdirSync(folder).flatMap((file) => {
      const source = readFileSync(new URL(file, folder), 'utf8');
      // Words between tags, and words given to what is shown or spoken.
      return [
        ...source.matchAll(/>\s*([A-Z][a-z]+ [^<>{}()=;]*)<\//g),
        ...source.matchAll(
          /\b(?:aria-label|title|name|label|heading)=["']([^"']+)["']/g,
        ),
      ].map(([, text]) => `${file}: ${text}`);
    });
    expect(found).toEqual([]);
  });
});
