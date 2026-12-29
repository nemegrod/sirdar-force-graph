// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { imageAddress } from '../../src/core/data/address.js';

afterEach(() => vi.unstubAllGlobals());

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('the address of an image', () => {
  it.each([
    ['https://a.example/x.png?b=1#c', 'https://a.example/x.png?b=1#c'],
    ['http://a.example/x.png', 'http://a.example/x.png'],
    ['HTTPS://A.EXAMPLE/X.png', 'https://a.example/X.png'],
    // What the browser would leave out is gone from what is handed on.
    [' \n\thttps://a.example/a b\u0000 ', 'https://a.example/a%20b'],
    ['ht\ntps://a.example/x.png', 'https://a.example/x.png'],
    ['/x.png', new URL('/x.png', document.baseURI).href],
    ['pictures/x.png', new URL('pictures/x.png', document.baseURI).href],
    ['//a.example/x.png', `${location.protocol}//a.example/x.png`],
    [PNG, PNG],
    ['DATA:IMAGE/svg+xml,%3Csvg/%3E', 'data:IMAGE/svg+xml,%3Csvg/%3E'],
  ])('is taken as it is read: %j', (given, read) => {
    expect(imageAddress(given)).toBe(read);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '  javascript:alert(1)',
    '\u0001javascript:alert(1)',
    'java\nscr\tipt\r:alert(1)',
    'blob:https://a.example/1b9d6bcd',
    ' BLOB:https://a.example/1b9d6bcd',
    'file:///etc/hosts',
    'data:text/html,<script>alert(1)</script>',
    'data:text/html;image/png,x',
    'data: image/png,x',
    'da\nta:text/html,x',
    'data:,x',
    'ftp://a.example/x.png',
    'about:blank',
    'https://',
    'https://a b/x.png',
    'http://[x',
  ])('is refused: %j', (given) => {
    expect(imageAddress(given)).toBeNull();
  });

  it('is not the page itself, however it is written', () => {
    const page = '/app/page?token=1';
    history.replaceState(null, '', `${page}#here`);
    const own = ['', ' \n\t', '#', '#other', page, `${page}#x`, '?token=1'];
    for (const text of [...own, location.href]) {
      expect(imageAddress(text), text).toBeNull();
    }
    expect(imageAddress('x.png')).toBe(`${location.origin}/app/x.png`);

    // With a base the empty text is read as that, and the page stays the page.
    const base = document.createElement('base');
    base.href = 'https://b.example/files/';
    document.head.append(base);
    for (const text of ['', '#', 'https://b.example/files/', location.href]) {
      expect(imageAddress(text), text).toBeNull();
    }
    expect(imageAddress('x.png')).toBe('https://b.example/files/x.png');
    base.remove();
    history.replaceState(null, '', '/');
  });

  it.each([
    undefined,
    null,
    1,
    {},
    [PNG],
    { toString: () => PNG },
    new URL(PNG),
  ])('is a text: %s', (given) => {
    expect(imageAddress(given)).toBeNull();
  });

  it('is read without a page when it is whole', () => {
    vi.stubGlobal('document', undefined);
    expect(imageAddress('https://a.example/x.png')).not.toBeNull();
    expect(imageAddress(PNG)).toBe(PNG);
    expect(imageAddress('/x.png')).toBeNull();
  });
});
