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
  const [selected, setSelected] = useState<GraphNode | null>(null);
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
          disabled={selected === null}
          onClick={() => {
            if (selected !== null) graph.current?.pin(selected.id);
          }}
        >
          Pin the selected node
        </button>
        <output>
          {selected === null
            ? 'No node is selected'
            : `Selected: ${selected.id}`}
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
          onSelect={setSelected}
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
