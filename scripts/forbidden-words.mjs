/** Whatever runs text as markup or code, makes a request or stores. */
const FORBIDDEN = [
  /\b(innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML)\b/,
  /\bdocument\.write/,
  /\bDOMParser\b/,
  /\beval\b/,
  /\bnew (Function|Worker)\b/,
  /\bcreateObjectURL\b/,
  /\.html\(/,
  /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/,
  /\b(localStorage|sessionStorage|indexedDB|cookie)\b/,
  // A `style` element, or a `style` attribute as markup.
  /\b(createElement|append|insert)\(\s*['"`](svg:)?style['"`]/,
  /\b(createElementNS|setAttributeNS)\([^)]*['"`]style['"`]/,
  /\b(setAttribute|attr)\(\s*['"`]style['"`]/,
  /<style\b/,
  // The words of a field of knowledge or of a framework for styles.
  /\b(rdf|owl|ontology|turtle|bootstrap)\b/i,
];

/**
 * The patterns that a text of the package breaks. The source and what is built
 * from it are held to the same list.
 *
 * @param {string} text
 */
export function forbiddenWords(text) {
  // The icons keep the notice of where they come from.
  const own = text.replace(/Bootstrap (Icons|Authors)/g, '');
  return FORBIDDEN.filter((word) => word.test(own)).map(({ source }) => source);
}
