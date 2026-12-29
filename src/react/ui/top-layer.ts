/**
 * Shows an element over the whole page, as `popover="manual"`, where it stands
 * in the tree, so that it inherits the variables of the graph. Where the browser
 * has no such layer, it stays a positioned element, without the attribute, which
 * would hide it.
 */
export function showOnTop(element: HTMLElement): void {
  if (typeof element.showPopover !== 'function') return;
  if (element.hasAttribute('popover')) return;
  element.setAttribute('popover', 'manual');
  element.showPopover();
}
