/**
 * Compares two texts by code point. The operator `<` compares UTF-16 units,
 * which puts characters above U+FFFF before some of those below.
 */
export function compareCodePoints(a: string, b: string): number {
  for (let i = 0; ; i += 1) {
    const x = a.codePointAt(i);
    const y = b.codePointAt(i);
    if (x === undefined || y === undefined) return a.length - b.length;
    if (x !== y) return x - y;
  }
}
