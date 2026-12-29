import type { RefObject } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, LayoutKind } from '../../core/types.js';
import { Menu } from '../ui/Menu.js';
import type { MenuItem } from '../ui/Menu.js';

/** The layouts in the order of the menu, with their texts. */
const LAYOUTS = [
  ['force', 'layoutForce', 'layoutForceLine'],
  ['layered', 'layoutLayered', 'layoutLayeredLine'],
  ['radial', 'layoutRadial', 'layoutRadialLine'],
  ['grouped', 'layoutGrouped', 'layoutGroupedLine'],
] as const;

export function layoutName(layout: LayoutKind, texts: GraphTexts): string {
  const found = LAYOUTS.find(([id]) => id === layout);
  return found === undefined ? '' : texts[found[1]];
}

interface LayoutMenuProps {
  graph: ForceGraphHandle;
  layout: LayoutKind;
  texts: GraphTexts;
  /** The box of the button that opened the menu. */
  box: DOMRect;
  notOutside: readonly RefObject<Element | null>[];
}

/** The choice of the layout, and "Reset layout". */
export function LayoutMenu({
  graph,
  layout,
  texts,
  box,
  notOutside,
}: LayoutMenuProps) {
  const choices: MenuItem[] = LAYOUTS.map(([id, name, line]) => ({
    id,
    label: texts[name],
    hint: texts[line],
    checked: id === layout,
    onChoose: () => {
      if (id !== layout) graph.setLayout(id);
    },
  }));
  return (
    <Menu
      name={texts.layout}
      heading={texts.layout}
      sectionHeading
      width={200}
      items={[
        ...choices,
        {
          id: 'reset',
          label: texts.resetLayout,
          hint: texts.resetLayoutLine,
          dividerBefore: true,
          onChoose: () => graph.resetLayout(),
        },
      ]}
      anchor={{ kind: 'above', box }}
      notOutside={notOutside}
      onClose={() => graph.close('layout')}
    />
  );
}
