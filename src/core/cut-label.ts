/** A label or a link's name as it is drawn: whole, or cut with an ellipsis. */
export function cutLabel(label: string, maxLength: number): string {
  const points = [...label];
  return points.length > maxLength
    ? `${points.slice(0, maxLength).join('')}…`
    : label;
}
