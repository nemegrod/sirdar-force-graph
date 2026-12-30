import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { svgShape } from 'sirdar-force-graph';
import type {
  ForceGraphHandle,
  GraphLink,
  GraphMesh,
  GraphNode,
  GraphSettings,
} from 'sirdar-force-graph';
import { ForceGraph } from 'sirdar-force-graph/react';
import 'sirdar-force-graph/style.css';
import './additions.css';

const INK = '#2b2b2b';
const GREEN = '#4e8a57';
const RED = '#b3402e';

/** A sheet of paper with a dark outline and one dashed line in it. */
const sheet = (line: string) =>
  svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="${INK}" stroke-width="1.5">
    <path fill="#ffffff" ${line} d="M4 2H15L20 7V22H4Z"/>
    <path fill="none" stroke-dasharray="2 1.5" ${line} d="M7 14H17"/>
  </svg>`);
const steadySheet = sheet('vector-effect="non-scaling-stroke"');
const growingSheet = sheet('');

/** A flag that takes the colour of its node. */
const flag = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="12" fill="#eceae4"/>
    <path fill="currentColor" d="M7 5H9V19H7Z M10 5H18L16 8.5L18 12H10Z"/>
  </svg>`);

/** A box whose lines take the colour of its link, empty or with a tick. */
const box = (tick: string) =>
  svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
    <rect x="2" y="2" width="12" height="12" rx="2" vector-effect="non-scaling-stroke"/>${tick}
  </svg>`);
const emptyBox = box('');
const tickedBox = box(
  '<path d="M5 8L7 10.5L11 5.5" vector-effect="non-scaling-stroke"/>',
);

/** Drawn for this page, which lies beside it. */
const LANDSCAPE = './additions-image.svg';

/** Walls and a roof, each in a colour of its own. */
const house: GraphMesh = {
  // prettier-ignore
  corners: [
    -2, -2, 2,
    2, -2, 2,
    2, -2, -2,
    -2, -2, -2,
    -2, 1, 2,
    2, 1, 2,
    2, 1, -2,
    -2, 1, -2,
    0, 3.5, 0,
  ],
  parts: [
    {
      // prettier-ignore
      triangles: [
        0, 1, 5, 0, 5, 4,
        1, 2, 6, 1, 6, 5,
        2, 3, 7, 2, 7, 6,
        3, 0, 4, 3, 4, 7,
        3, 2, 1, 3, 1, 0,
      ],
      color: '#e3cfa4',
    },
    { triangles: [4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 4, 8], color: RED },
  ],
};

/** Without a colour, so that it takes that of its node. */
const pyramid: GraphMesh = {
  corners: [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 2, 0],
  triangles: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 3, 2, 0, 2, 1],
};

const link = (source: string, target: string): GraphLink => ({
  source,
  target,
});
const LIMIT_RANGE = { min: 3, max: 12, step: 1 };

interface Section {
  readonly name: string;
  /** What to try, and what to expect. */
  readonly lines: readonly string[];
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
  readonly settings?: GraphSettings;
}

const SECTIONS: readonly Section[] = [
  {
    name: 'Icons',
    lines: [
      'The two sheets with "same lines" have a white fill, a dark outline and one dashed line inside. The lines are as thick on the small sheet as on the large one.',
      'The two sheets with "growing lines" are the same icon, but its lines follow the size: thin on the small sheet, thick on the large one.',
      'The two flags are one icon in two colours. Each takes the colour of its node.',
      'Zoom with the wheel: all lines grow and shrink with the graph.',
      'Drag a sheet and let go: it stays, and a line round the icon shows that it is pinned.',
    ],
    nodes: [
      { id: 'Small, same lines', shape: steadySheet, size: 10 },
      { id: 'Large, same lines', shape: steadySheet, size: 40 },
      { id: 'Small, growing lines', shape: growingSheet, size: 10 },
      { id: 'Large, growing lines', shape: growingSheet, size: 40 },
      { id: 'Green flag', shape: flag, size: 20, color: GREEN },
      { id: 'Red flag', shape: flag, size: 20, color: RED },
    ],
    links: [
      link('Small, same lines', 'Large, same lines'),
      link('Small, growing lines', 'Large, growing lines'),
      link('Green flag', 'Red flag'),
      link('Large, same lines', 'Large, growing lines'),
      link('Large, same lines', 'Green flag'),
    ],
  },
  {
    name: 'Borders and pins',
    lines: [
      'Four nodes have a line inside their edge: solid or dashed, thin or wide. "No border" is there to compare with.',
      '"Hollow" has no fill, only its border.',
      '"Wide border" is a square with a line of 6 px. Its outer corners are slightly rounded, like those of a square without a border.',
      'Drag a node with a border and let go. It is pinned: a thin ring appears outside the edge, and nothing of it is seen inside "Hollow". On "No border" the edge itself is the mark.',
      'Click a node, then press "Pin the selected node" below. It is marked in the same way and stays where it is.',
      'Press "Unpin all" at the bottom right: the marks go away.',
    ],
    nodes: [
      { id: 'Solid', size: 22, color: '#dfe9f3', border: { width: 2 } },
      {
        id: 'Dashed',
        size: 22,
        color: '#f6e7c8',
        border: { color: RED, width: 2, line: 'dashed' },
      },
      {
        id: 'Hollow',
        size: 22,
        color: 'transparent',
        border: { color: GREEN, width: 2 },
      },
      {
        id: 'Wide border',
        size: 24,
        shape: 'square',
        color: '#dfe9f3',
        border: { color: '#3e6fa3', width: 6 },
      },
      { id: 'No border', size: 22, shape: 'square', color: '#dfe9f3' },
    ],
    links: [
      link('Solid', 'Dashed'),
      link('Dashed', 'Hollow'),
      link('Hollow', 'Wide border'),
      link('Wide border', 'No border'),
      link('No border', 'Solid'),
    ],
  },
  {
    name: 'Images',
    lines: [
      'Four nodes show the same landscape, cut to a circle, a square or the outline of the sheet. It keeps its proportions, and what is too wide is cut off on both sides.',
      '"Square" has its border over the image, and "Sheet" its outline and its dashed line.',
      '"Faint" lets the red of its node through, since its image has the opacity 0.4.',
      '"Missing" asks for an image that does not exist. It is a plain green node, without a sign of a broken picture.',
      'Drag "Circle" and let go: a thin ring outside the image shows the pin.',
      'Search for a node and choose it: the others are dimmed, images too.',
      'Press "3D view": the same nodes without images.',
    ],
    nodes: [
      { id: 'Circle', size: 28, image: { src: LANDSCAPE } },
      {
        id: 'Square',
        size: 28,
        shape: 'square',
        border: { color: INK, width: 3 },
        image: { src: LANDSCAPE },
      },
      { id: 'Sheet', size: 32, shape: steadySheet, image: { src: LANDSCAPE } },
      {
        id: 'Faint',
        size: 28,
        color: RED,
        image: { src: LANDSCAPE, opacity: 0.4 },
      },
      {
        id: 'Missing',
        size: 28,
        color: GREEN,
        image: { src: './there-is-no-such-image.svg' },
      },
    ],
    links: [
      link('Circle', 'Square'),
      link('Square', 'Sheet'),
      link('Sheet', 'Faint'),
      link('Faint', 'Missing'),
      link('Missing', 'Circle'),
    ],
  },
  {
    name: 'Marks on links',
    lines: [
      'From "Plan" to "Build" the line is straight, with an empty box and the text "to do". From "Build" to "Test" it is green, and so is its ticked box.',
      'Between "Test" and "Ship" there are two curves, each with its own mark. "Ship" has a loop with a ticked box at its far end.',
      'Every box stands upright, and no line crosses it. Drag a node: the marks follow.',
      'Point at a box: the tooltip is that of its link.',
      'Zoom far out: the text "to do" goes and the boxes stay. Point at "Plan", and it is back.',
      'Open the settings at the bottom right and switch on "Link labels": each name stands level under the mark of its own link, and the two do not cover each other. One of the two curves has no name.',
    ],
    nodes: [
      { id: 'Plan', size: 14, color: '#8a5fa0' },
      { id: 'Build', size: 14, color: '#3e6fa3' },
      { id: 'Test', size: 14, color: GREEN },
      { id: 'Ship', size: 14, color: RED },
    ],
    links: [
      {
        ...link('Plan', 'Build'),
        label: 'leads to',
        mark: { shape: emptyBox, text: 'to do' },
      },
      {
        ...link('Build', 'Test'),
        label: 'is checked by',
        color: GREEN,
        mark: { shape: tickedBox },
      },
      {
        ...link('Test', 'Ship'),
        label: 'allows',
        mark: { shape: tickedBox },
      },
      {
        ...link('Ship', 'Test'),
        mark: { shape: emptyBox },
      },
      {
        ...link('Ship', 'Ship'),
        label: 'repeats',
        mark: { shape: tickedBox },
      },
    ],
    settings: { layout: { linkDistance: 160 } },
  },
  {
    name: 'Levels',
    lines: [
      'All links point from the many to the few. Still "Food" is alone at the top, with the two kinds of food in the row below.',
      '"Not sorted" has no level of its own and comes last, in the lowest row.',
      'Press the layout button at the bottom right and choose "Radial": "Food" is in the middle, the kinds on the first ring, and "Not sorted" on the outermost.',
      'The texts about "Layered" and "Radial" in that menu are given by this page.',
      'Choose "Force": the levels have no effect there.',
    ],
    nodes: [
      { id: 'Not sorted', size: 12, color: '#8a8883' },
      { id: 'Food', level: 0, size: 18, color: '#8a5fa0' },
      { id: 'Fruit', level: 1, size: 14, color: RED },
      { id: 'Vegetable', level: 1, size: 14, color: GREEN },
      // A number that leaves some out: only the order counts.
      ...['Apple', 'Pear', 'Plum'].map((id) => ({ id, level: 5, color: RED })),
      ...['Carrot', 'Leek'].map((id) => ({ id, level: 5, color: GREEN })),
    ],
    links: [
      link('Fruit', 'Food'),
      link('Vegetable', 'Food'),
      link('Not sorted', 'Food'),
      ...['Apple', 'Pear', 'Plum'].map((id) => link(id, 'Fruit')),
      ...['Carrot', 'Leek'].map((id) => link(id, 'Vegetable')),
    ],
    settings: {
      layout: { kind: 'layered' },
      texts: {
        layoutLayeredLine:
          'Rows from the top, from the general to the special.',
        layoutRadialLine:
          'Rings from the middle, from the general to the special.',
      },
    },
  },
  {
    name: 'Limit: make room',
    lines: [
      'At most 6 nodes are shown. The row at the top tells that there are 9.',
      'Right-click "Library" and choose "Expand". A question comes up, since its three books do not fit.',
      'Press "Make room": the books come in, and three other places with a single link go away.',
      'Open the settings at the bottom right: the slider "Node limit" changes the 6.',
    ],
    nodes: [
      { id: 'Town', size: 16, color: '#8a5fa0' },
      { id: 'Library', size: 14, color: '#3e6fa3' },
      ...['Park', 'Pool', 'Theatre', 'Square'].map((id) => ({ id })),
      ...['Atlas', 'Novel', 'Cookbook'].map((id) => ({ id, color: RED })),
    ],
    links: [
      ...['Library', 'Park', 'Pool', 'Theatre', 'Square'].map((id) =>
        link('Town', id),
      ),
      ...['Atlas', 'Novel', 'Cookbook'].map((id) => link('Library', id)),
    ],
    settings: { limit: { nodes: 6 }, sliders: { limit: LIMIT_RANGE } },
  },
  {
    name: 'Limit: only focus helps',
    lines: [
      'At most 5 nodes are shown, and all five gates have two links.',
      'Right-click "Red gate" and choose "Expand". "Make room" cannot be pressed, since no gate can make way.',
      'Press "Focus on the node instead": you see five nodes, "Red gate" with "Yellow gate", "White gate", "Bench" and "Fountain".',
      'Press "Show full graph" at the top: the five gates are back.',
    ],
    nodes: [
      { id: 'Red gate', size: 14, color: RED },
      { id: 'Yellow gate', size: 14, color: '#f2c14e' },
      { id: 'Green gate', size: 14, color: GREEN },
      { id: 'Blue gate', size: 14, color: '#3e6fa3' },
      { id: 'White gate', size: 14, color: '#ffffff', border: {} },
      { id: 'Bench' },
      { id: 'Fountain' },
    ],
    links: [
      link('Red gate', 'Yellow gate'),
      link('Yellow gate', 'Green gate'),
      link('Green gate', 'Blue gate'),
      link('Blue gate', 'White gate'),
      link('White gate', 'Red gate'),
      link('Red gate', 'Bench'),
      link('Red gate', 'Fountain'),
    ],
    settings: { limit: { nodes: 5 }, sliders: { limit: LIMIT_RANGE } },
  },
  {
    name: 'Several selected nodes',
    lines: [
      'Click a node, then hold Shift and click two more. All three have a ring, and the line below names them in the order you chose them.',
      'Click one of them with Shift again: it leaves the selection.',
      'Up to 5 can be selected. Click a sixth with Shift: nothing changes, and the row at the top says why for 3 seconds.',
      'Drag one of the selected nodes: all move by the same distance, the one you hold stays under the pointer, and each is pinned where you let go. Try it zoomed in and zoomed out as well. A node that is not selected moves alone.',
      'Press "Unpin all" at the bottom right, then "Pin all selected" below: the selected nodes are pinned where they stand.',
      'Press "3D view" and drag the background to turn the graph. Select three nodes and drag one: they move together in the plane that faces you, and the rings follow. A drag with Shift still pans.',
      'Click the background without Shift: nothing is selected.',
      'By finger: one finger works as the mouse, two as the mouse with Shift. Tap a node, then tap two others, each with two fingers.',
      'Drag one of the three with one finger. Two fingers moving pan and zoom; a long press on a node opens its menu.',
    ],
    nodes: ['Ash', 'Beech', 'Cedar', 'Elm', 'Fir', 'Larch', 'Oak', 'Pine'].map(
      (id, i) => ({ id, size: 14, color: i % 2 === 0 ? GREEN : '#c9702e' }),
    ),
    links: [
      link('Ash', 'Beech'),
      link('Beech', 'Cedar'),
      link('Cedar', 'Elm'),
      link('Elm', 'Fir'),
      link('Fir', 'Larch'),
      link('Larch', 'Oak'),
      link('Oak', 'Pine'),
      link('Pine', 'Ash'),
      link('Beech', 'Larch'),
    ],
    settings: { selection: { max: 5 } },
  },
  {
    name: '3D',
    lines: [
      'Press "3D view" at the bottom right, and drag the background to turn the graph.',
      '"Sheet" and "Flag" are tiles cut from their icons. The outline and the line inside the sheet are there too; the dashes are closed in 3D.',
      '"House" is one form in two colours: light walls and a red roof.',
      'The two pyramids are one form without a colour. Each has the colour of its node.',
      'Click a node and press "Pin the selected node" below: it is pinned in 3D as well.',
    ],
    nodes: [
      { id: 'Sheet', shape: steadySheet, size: 26 },
      { id: 'Flag', shape: flag, size: 20, color: GREEN },
      { id: 'House', size: 26, color: '#e3cfa4', shape3D: house },
      { id: 'Red pyramid', size: 20, color: RED, shape3D: pyramid },
      { id: 'Green pyramid', size: 20, color: GREEN, shape3D: pyramid },
    ],
    links: [
      link('House', 'Sheet'),
      link('House', 'Flag'),
      link('House', 'Red pyramid'),
      link('House', 'Green pyramid'),
    ],
  },
];

function Shown({ name, lines, nodes, links, settings }: Section) {
  const graph = useRef<ForceGraphHandle>(null);
  const [selected, setSelected] = useState<readonly GraphNode[]>([]);
  const several = (settings?.selection?.max ?? 1) > 1;
  return (
    <div className="section">
      <aside>
        <h1>{name}</h1>
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={() => {
            for (const { id } of selected) graph.current?.pin(id);
          }}
        >
          {several ? 'Pin all selected' : 'Pin the selected node'}
        </button>
        <output>
          {selected.length === 0
            ? 'No node is selected'
            : `Selected: ${selected.map(({ id }) => id).join(', ')}`}
        </output>
      </aside>
      <main>
        <ForceGraph
          ref={graph}
          nodes={nodes}
          links={links}
          settings={{
            ...settings,
            texts: { ...settings?.texts, graphName: name },
          }}
          load3D={() => import('sirdar-force-graph/3d')}
          onSelect={(_, all) => setSelected(all)}
        />
      </main>
    </div>
  );
}

function Additions() {
  const [chosen, setChosen] = useState(SECTIONS[0]!);
  return (
    <div className="page">
      <nav>
        {SECTIONS.map((section) => (
          <button
            key={section.name}
            type="button"
            aria-pressed={section === chosen}
            onClick={() => setChosen(section)}
          >
            {section.name}
          </button>
        ))}
      </nav>
      {/* A graph of its own for each, which starts afresh when it is chosen. */}
      <Shown key={chosen.name} {...chosen} />
    </div>
  );
}

const element = document.querySelector('#app');
if (element === null) throw new Error('incomplete page');

createRoot(element).render(
  <StrictMode>
    <Additions />
  </StrictMode>,
);
