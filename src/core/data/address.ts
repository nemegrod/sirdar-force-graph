/**
 * The address of a picture as the browser reads it; null for what is no text, no
 * address or one of another kind. It is judged as it was read, so that no space
 * and no control character can hide another protocol.
 */
export function imageAddress(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  // Without a page only a whole address can be read.
  const base = typeof document === 'undefined' ? undefined : document.baseURI;
  let href: string;
  try {
    ({ href } = new URL(text, base));
  } catch {
    return null;
  }
  return /^(https?:|data:image\/)/i.test(href) ? href : null;
}
