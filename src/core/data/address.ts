/**
 * The address of a picture as the browser reads it; null for what is no text, no
 * address, one of another kind or the page itself. It is judged as it was read,
 * so that no space and no control character can hide another protocol.
 */
export function imageAddress(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  // Without a page only a whole address can be read.
  const page = typeof document === 'undefined' ? null : document;
  let href: string;
  try {
    ({ href } = new URL(text, page?.baseURI));
  } catch {
    return null;
  }
  if (/^data:image\//i.test(href)) return href;
  if (!/^https?:/.test(href)) return null;
  // An empty text and a fragment alone are read as the page, which the browser
  // would then ask for as a picture.
  const plain = withoutFragment(href);
  return page !== null &&
    [page.URL, page.baseURI].map(withoutFragment).includes(plain)
    ? null
    : href;
}

const withoutFragment = (address: string) => address.replace(/#.*$/s, '');
