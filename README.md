# sirdar-force-graph

An interactive force-directed graph for the browser, in 2D (SVG) and 3D (WebGL), with or without React.

You give it nodes and links. It draws them and lets people work with them: search, focus on a node and its neighbours, expand, collapse, hide, remove, move and pin, zoom, change the layout, and switch to 3D. The basic functions work by keyboard as well; [the newer ones need a mouse or a finger](#keyboard-and-pointer).

**How it relates to D3.** [D3](https://d3js.org/) gives you the parts: forces, zoom, drag, selections. This package is built with those parts and gives you the finished graph: what is shown and why, the camera, menus, keys, texts for screen readers. If you want to decide every step of the drawing yourself, use D3.

**What it leaves to you.** The graph does not know what your data means, so it decides nothing about it. Size, colour, shape, pattern and line come from your nodes and links. If a node with many links shall be larger, your application works out its size.

It is not

- a reader of any data format: you turn your data into nodes and links
- a source of legends, detail panels, sizes by number of links or colours by type
- an editor: the graph is a view of your data and never changes it
- meant for tens of thousands of nodes
- made for small screens

Licence: [Apache License 2.0](LICENSE).

> **Status:** 0.1.0 is not released yet. Until it is, [install it from a folder](#from-a-folder).

- [Install](#install)
- [Use it](#use-it)
- [Giving data anew](#giving-data-anew)
- [Pictures and 3D forms](#pictures-and-3d-forms)
- [Images](#images)
- [Marks on links](#marks-on-links)
- [Levels](#levels)
- [Many nodes](#many-nodes)
- [Several selected nodes](#several-selected-nodes)
- [Reference](#reference): [nodes](#nodes), [links](#links), [settings](#settings), [options and props](#options-and-props), [commands](#commands), [state](#state), [texts](#texts), [CSS variables](#css-variables)
- [Colours](#colours), [your own content](#your-own-content), [keyboard and pointer](#keyboard-and-pointer)
- [Environments and limits](#environments-and-limits)
- [Development](#development)

## Install

```sh
npm install sirdar-force-graph
npm install react react-dom    # only for the React component
npm install three@0.188        # only for 3D
```

Import the style sheet once:

```ts
import 'sirdar-force-graph/style.css';
```

| Entry                          | Holds                                         |
| ------------------------------ | --------------------------------------------- |
| `sirdar-force-graph`           | `createForceGraph`, `svgShape`, and all types |
| `sirdar-force-graph/react`     | `ForceGraph`, `useGraphState`                 |
| `sirdar-force-graph/3d`        | The 3D graph; only for `load3D`               |
| `sirdar-force-graph/style.css` | The style sheet                               |

With TypeScript, 3D needs no types of `three`.

### From a folder

Beside the folder of your application, get [the repository](https://github.com/nemegrod/sirdar-force-graph) and build it:

```sh
git clone https://github.com/nemegrod/sirdar-force-graph.git
cd sirdar-force-graph
npm ci
npm run build
```

Then, in your application:

```sh
npm install ../sirdar-force-graph
```

npm makes a link to the folder and builds nothing, so build again after a change (`npm run build -- --watch` goes on doing so). A linked package finds its own copies of React and `three`; tell your bundler to use yours. In Vite:

```ts
// vite.config.ts
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
});
```

## Use it

### With React

The graph fills its parent, which must have a height.

```tsx
import { useState } from 'react';
import type { GraphLink, GraphNode } from 'sirdar-force-graph';
import { ForceGraph } from 'sirdar-force-graph/react';
import 'sirdar-force-graph/style.css';

const nodes: GraphNode[] = [
  { id: 'app', label: 'My app', color: '#3e6fa3', size: 14 },
  { id: 'd3', label: 'D3', color: '#3e6fa3' },
  { id: 'isc', label: 'ISC', color: '#c9702e', group: 'Licence' },
];
const links: GraphLink[] = [
  { source: 'app', target: 'd3', label: 'uses' },
  { source: 'd3', target: 'isc', label: 'licence', line: 'dashed' },
];

export function MyGraph() {
  const [licences, setLicences] = useState(true);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  return (
    <div style={{ height: 600 }}>
      <ForceGraph
        className="graph"
        nodes={nodes}
        links={links}
        settings={{
          layout: { kind: 'force' },
          sliders: { repulsion: { normal: 300 } },
          insets: { bottom: 88 },
          texts: { graphName: 'My graph', focus: 'Focus' },
        }}
        controls={['zoom', 'fit', 'pin', '3d', 'settings', 'layout']}
        menu={['focus', 'expand', 'collapse', 'hide', 'remove']}
        search={{ onChoose: 'highlight' }}
        load3D={() => import('sirdar-force-graph/3d')}
        isVisible={(node) => licences || node.group !== 'Licence'}
        onReveal={() => setLicences(true)}
        onSelect={(node) => setSelected(node)}
      />
      <p>{selected === null ? 'Nothing is selected' : selected.label}</p>
    </div>
  );
}
```

Only `nodes` and `links` are required. Everything else here has a default, and most of what is written out above is that default.

- **Your filter.** `isVisible` says which nodes may be shown. When someone searches for a node that it keeps away, the search card offers "Show it" and calls `onReveal`, where you loosen the filter. Without `onReveal` it does not offer that.
- **Room for your own panels.** `insets` keeps the graph and its cards clear of them, here 88 px at the bottom.
- **Leaving parts out.** `controls`, `search`, `menu`, `nodeMenu`, `statusRow`, `limitQuestion` and `gestureHint` each take `false`.

### Without React

```ts
import { createForceGraph } from 'sirdar-force-graph';
import 'sirdar-force-graph/style.css';

// The element must have a size of its own.
const graph = createForceGraph(document.querySelector('#graph')!, {
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  links: [{ source: 'a', target: 'b' }],
  onSelect: (node) => console.log(node?.label),
});

graph.focus('a');
graph.update({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  links: [{ source: 'a', target: 'c' }],
});
graph.destroy();
```

This draws the graph with its keys, tooltips and gestures. The cards around it (search, controls, menu, status) are the React component's. Without React you build your own from the [commands](#commands) and the [state](#state). For a menu, give `onNodeMenu`.

### 3D

```ts
const load3D = () => import('sirdar-force-graph/3d');
```

Given as `load3D`, this function adds the button "3D view". The code of 3D, `three` included, is loaded the first time someone presses it, and not before. Without `load3D` there is no 3D. Pins of 2D and 3D are kept apart, and 3D always has the force layout.

When the browser has no WebGL 2, or the code cannot be loaded, the graph stays in 2D and says so.

### Reading the state and giving commands

```tsx
import { useState } from 'react';
import type { ForceGraphHandle } from 'sirdar-force-graph';
import { ForceGraph, useGraphState } from 'sirdar-force-graph/react';

const nodes = [{ id: 'a' }, { id: 'b' }];
const links = [{ source: 'a', target: 'b' }];

export function GraphWithCounts() {
  const [graph, setGraph] = useState<ForceGraphHandle | null>(null);
  const state = useGraphState(graph);
  return (
    <>
      <button onClick={() => graph?.fit()}>Fit</button>
      <p>{state?.nodes.shown} nodes are shown</p>
      <ForceGraph ref={setGraph} nodes={nodes} links={links} />
    </>
  );
}
```

In React, use `useGraphState` for what you display, not `onChange` with a state of your own: only the hook renders in time for the drawing that belongs to the change.

Without React, `graph.state()` reads the state and `graph.subscribe(listener)` or `onChange` tells of changes.

## Giving data anew

In React you may make nodes, links, settings and functions anew at every render. They are compared by content, and what is equal changes nothing. When the data does change, nodes that stay keep their place, pins and state, and the view does not jump.

> **The exception: functions and class instances inside a node or link.** You may put members of your own on a node. But a member that is a _new_ function or a _new_ instance of a class (a `Date`, a `Map`) each time always counts as different. It is told as a change each time. If your component also reads the state, one render then follows another without end. The same holds for a new array with a gap, such as `[1, , 3]` or one filled by index with places left out.
>
> Make such a member once, outside the render or with `useMemo`. Or keep it outside the node and look it up by `id`.

```tsx
import { useMemo } from 'react';
import { ForceGraph } from 'sirdar-force-graph/react';

interface Props {
  rows: { id: string; changed: string }[];
}

// Wrong: a new Date for every node at every render.
export function Wrong({ rows }: Props) {
  const nodes = rows.map(({ id, changed }) => ({
    id,
    changed: new Date(changed),
  }));
  return <ForceGraph nodes={nodes} links={[]} />;
}

// Right: new ones only when the rows are others.
export function Right({ rows }: Props) {
  const nodes = useMemo(
    () => rows.map(({ id, changed }) => ({ id, changed: new Date(changed) })),
    [rows],
  );
  return <ForceGraph nodes={nodes} links={[]} />;
}
```

Do not alter a node in place; give a new one.

Items that cannot be used are left out: a node whose `id` is taken, a link with an end that is not a node. They are in `state().ignored`, and the console gets one warning.

## Pictures and 3D forms

A node is a circle or a square, or a picture that you give as an SVG. In 3D it is a sphere, a cube, a tile cut from the picture, or a mesh of your own.

| `shape`                  | In 2D       | In 3D without `shape3D` | `size` is                                                                                                          |
| ------------------------ | ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `'circle'`, or none      | A circle    | A sphere                | Its radius                                                                                                         |
| `'square'`               | A square    | A cube                  | The radius of a circle with the area of the square; the cube has the same side                                     |
| What `svgShape` has made | The picture | A tile                  | The distance from its middle, that of the box round its forms, to their farthest point, without the width of lines |

`shape3D` replaces the form in 3D, whatever `shape` is, and changes nothing in 2D. It is `'sphere'`, `'cube'` or a [mesh](#a-mesh), whose farthest corner is at the distance `size` from the middle. It cannot be an SVG.

**Colours.** A picture and a mesh have the colours you write in them. The `color` of a node goes into a picture where the SVG says `currentColor`, and on a mesh that has neither a colour of its own nor parts. One shape or mesh can so serve nodes of any colour. `pattern` is for circles, squares, spheres and cubes only, and `border` for circles and squares in 2D.

### A picture from an SVG

`svgShape` takes the text of an SVG, not an address or an element:

```tsx
import { svgShape } from 'sirdar-force-graph';
import type { GraphNode } from 'sirdar-force-graph';
import { ForceGraph } from 'sirdar-force-graph/react';

// Made once, outside the render, and shared by all nodes that have it.
const parcel = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <path fill="#a9743f" d="M2 8L6 3H18L22 8V21H2Z"/>
    <path fill="#f0d9a8" d="M10 3H14V13H10Z"/>
  </svg>`);

const nodes: GraphNode[] = [
  { id: 'a', label: 'Parcel A', size: 16, shape: parcel },
  { id: 'b', label: 'Parcel B', size: 16, shape: parcel },
  // The picture in 2D, and a green sphere in 3D.
  { id: 'c', shape: parcel, shape3D: 'sphere', color: '#4e8a57' },
];
const links = [{ source: 'a', target: 'b' }];

export function Parcels() {
  return (
    <div style={{ height: 400 }}>
      <ForceGraph
        nodes={nodes}
        links={links}
        settings={{ tile: { thickness: 6 } }}
        load3D={() => import('sirdar-force-graph/3d')}
      />
    </div>
  );
}
```

The tile is `tile.thickness` thick and turns with the graph. Both sides show the picture, mirrored from behind, and its edges have the colour of the fill or line they belong to. Lines are part of the tile. Their dashes are closed there, and a line with a constant width can be up to a quarter wider or thinner than in 2D.

**What is read.** The forms `path`, `rect`, `circle`, `ellipse`, `polygon`, `polyline` and `line`, also in groups, with the attribute `transform`, both fill rules and their lines. The fill comes from the attribute `fill` or from the element's own `style`, and is inherited as in any SVG. `viewBox` and empty margins count for nothing. A form that is hidden is left out, and so is one with neither a fill nor a line that is seen.

**Lines.** Of a stroke the attributes `stroke`, `stroke-width`, `stroke-dasharray`, `stroke-linejoin`, `stroke-linecap` and `stroke-opacity` are read, from the attribute or the element's own `style`, and inherited. A form without a `stroke` has no line. A line grows with `size`, as the rest of the picture does. With `vector-effect="non-scaling-stroke"` on the form itself, its width and dashes are px at 100 % zoom whatever `size` is; unlike in a browser, they still follow the zoom of the graph. The width of lines does not count for `size`: half of an outer line lies beyond it. Links, rings and the label keep clear of the lines. A pattern that would cut a form into more than 1,000 dashes and gaps is drawn closed.

**Which colour a form gets.** A form without a fill is black, as in any SVG. So is one whose fill cannot be used: a gradient, or a value that is not a [colour](#colours). The same holds for a `stroke`, except that a form without one has no line. `currentColor` is the `color` of the node. When the node has none, it is the `color` given in the SVG, and black when that gives none either.

**What is dropped.** Markers, `stroke-miterlimit`, `stroke-dashoffset`, `paint-order`, gradients, partial transparency, filters, masks and clip paths, text, images, `use` and what is only defined for it, an SVG inside the SVG, `foreignObject`, a `transform` inside `style`, style sheets, animation, scripts and links. A form with lengths in per cent or in units other than `px` is dropped too, and so is a line with such a width. A form that is partly transparent is drawn opaque. When something that would be seen is dropped, one warning in the console names the kinds, for example `gradients, text`. Markers, the three properties of strokes and a `transform` inside `style` are not among them.

`svgShape` never throws. If the text is not an SVG, is longer than 100,000 characters or has no form to draw, the shape cannot be used, the console says why, and the node is drawn as if it had no `shape`. On a server it gives no error either, but colours cannot be read there, so make the shape in the browser.

**Making an icon ready:**

- Give an outline `vector-effect="non-scaling-stroke"` when it shall be as thick on a small node as on a large one.
- Write colours as `fill` and `stroke` on the forms or on a group, not as classes of a style sheet.
- Write `currentColor` where the `color` of the node shall go. One shape then serves every colouring.
- An icon that gives no fill comes out black, whatever the `color` of the node. One `fill="currentColor"` on the `svg` element is often enough.
- Give an icon of thin forms a plate, for instance a circle in the SVG itself. It is then easier to read and to take hold of, and makes a better tile.

All of this in an icon that takes the colour of its node:

```ts
import { svgShape } from 'sirdar-force-graph';
import type { GraphNode } from 'sirdar-force-graph';

const flag = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="12" fill="#eceae4"/>
    <path fill="currentColor" d="M7 5H9V19H7Z M10 5H18L16 8.5L18 12H10Z"/>
  </svg>`);

export const nodes: GraphNode[] = [
  { id: 'open', shape: flag, color: '#4e8a57' },
  { id: 'closed', shape: flag, color: '#b3402e' },
];
```

### A mesh

A mesh is an object with plain arrays of numbers:

| Attribute   | Type         | Default                                 | Meaning                                                                                            |
| ----------- | ------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `corners`   | `number[]`   | Required                                | x, y and z of each corner, one after the other, in any unit                                        |
| `triangles` | `number[]`   | Required                                | Three numbers of corners for each triangle, counted from 0, counterclockwise seen from the outside |
| `color`     | `string`     | The `color` of the node, else `#8a8883` | The colour of the whole form; see [Colours](#colours)                                              |
| `parts`     | `MeshPart[]` | None                                    | In place of `triangles` and `color`, for [several colours](#a-mesh-in-several-colours)             |

As 3D is first seen, x runs to the right, y up and z toward the viewer. The middle of the box round the corners, along the axes, stands at the node's place.

```ts
import type { GraphMesh, GraphNode } from 'sirdar-force-graph';

const pyramid: GraphMesh = {
  corners: [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 2, 0],
  triangles: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 3, 2, 0, 2, 1],
};

export const nodes: GraphNode[] = [
  // The colour of the circle in 2D, and of the mesh, which has none itself.
  { id: 'a', color: '#b3402e', size: 12, shape3D: pyramid },
  { id: 'b', color: '#4e8a57', size: 12, shape3D: pyramid },
];
```

Each triangle is lit as a flat surface. A mesh has no textures, and the package reads no model files. Typed arrays are not taken; `Array.from` makes a plain one.

A mesh cannot be used if it has no triangle, a list whose length is not a multiple of three, a coordinate that is not a finite number, a triangle that names a corner that is not there, or all corners in one place. The same holds for a mesh with both `triangles` and `parts`, with an empty list of parts, or with a faulty part: none is drawn in part. The node then gets the form that follows from `shape`, and the console says how many nodes it concerns. That is examined when 3D is shown. A `color` that cannot be used counts as omitted, and the mesh is still drawn.

#### A mesh in several colours

Give `parts` in place of `triangles`. Each part has `triangles` between the corners of the mesh, which all parts share, and a `color`:

```ts
import type { GraphMesh } from 'sirdar-force-graph';

// The pyramid above, with red sides and a grey base.
export const pyramid: GraphMesh = {
  corners: [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 2, 0],
  parts: [
    { triangles: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4], color: '#b3402e' },
    { triangles: [0, 3, 2, 0, 2, 1], color: '#6b6862' },
  ],
};
```

A mesh has its own colours or that of the node, never both: with `parts` the `color` of the node has no effect on the mesh, and neither has a `color` beside `parts`. So give every part a colour; one without a colour that can be used is `#8a8883`. The parts are one form: it is sized, selected and marked as a whole.

### Make each once

Make a shape or a mesh once, outside the render, and give the same object to all nodes that have it. Do not alter it afterwards. Equal ones made anew change nothing in the graph, but they have to be compared each time, and that takes longer the more there are. See also [the size of the graph](#environments-and-limits).

### Colours and contrast are yours

The package draws pictures and meshes in the colours that they and their nodes have, in 3D under its light. No CSS variable replaces them, and nothing checks their contrast. A black icon can disappear on a dark `--sfg-background`, and a pale one on a white. See to it that they read on the backgrounds you use, at the size they are drawn, or give a picture a plate.

## Images

A node can show an image in 2D, for example a photo or a logo. It is cut to the edge of the node: the circle, the square, or the outer contour of a picture made with `svgShape`, holes covered.

```ts
import type { GraphNode } from 'sirdar-force-graph';

export const nodes: GraphNode[] = [
  { id: 'garden', size: 24, image: { src: '/images/garden.jpg' } },
  {
    id: 'pond',
    size: 24,
    shape: 'square',
    color: '#3e6fa3',
    border: { width: 2 },
    image: { src: 'https://images.example/pond.png', opacity: 0.6 },
  },
];
```

| Member    | Type     | Default  | Meaning                                                           |
| --------- | -------- | -------- | ----------------------------------------------------------------- |
| `src`     | `string` | Required | The address of the image                                          |
| `opacity` | `number` | `1`      | Of the image alone, from 0 to 1; what lies under it shows through |

The image fills the node and keeps its proportions, and what is too much is cut off equally on both sides. It lies over the fill, the pattern and the filled forms of a picture, and under the border and the lines of a picture. Nothing moves when it comes. 3D shows no images, and screen readers are not told of them: say what matters in `label` or `description`.

**Which addresses are taken.** `http:` and `https:`, those relative to the page, and `data:` of an image type. Any other, such as `javascript:`, `blob:` and `file:`, and an empty text or the address of the page itself, counts as omitted and is never handed to the browser; the console then says how many nodes have something that cannot be used.

**When an image does not come**, the node is drawn as if it had none, and nobody is told. An address that has failed is not tried again by the same graph; a failed `data:` text is forgotten when no node has it any more.

**The browser fetches the image**, only for nodes that are shown, in 2D or while 3D is in view, and once for each address. The package itself makes no request and reads nothing of the image. That means for you:

- A content security policy of your page has to allow the addresses in `img-src`, `data:` included if you use it. Else the plain nodes are seen.
- The server behind an address learns that your page is looked at, and from which network address. What more it is told of the page follows from the referrer policy of your page, as for its other images. The browser also sends the cookies it has for that server, as with any picture on a page.
- Do not hand on addresses that you do not trust.

## Marks on links

A link can carry a mark at its middle in 2D: a small picture made with `svgShape`, a short text, or both. The package has no pictures of its own. Here are an empty and a ticked box to copy:

```ts
import { svgShape } from 'sirdar-force-graph';
import type { GraphLink } from 'sirdar-force-graph';

const emptyBox = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
    <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
  </svg>`);
const tickedBox = svgShape(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
    <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
    <path d="M5 8L7 10.5L11 5.5" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
  </svg>`);

export const links: GraphLink[] = [
  { source: 'a', target: 'b', mark: { shape: emptyBox, text: 'to do' } },
  { source: 'b', target: 'c', color: '#4e8a57', mark: { shape: tickedBox } },
];
```

| Member  | Type       | Default | Meaning                                                               |
| ------- | ---------- | ------- | --------------------------------------------------------------------- |
| `shape` | `SvgShape` | None    | The picture, 10 px on its longer side at 100 % zoom                   |
| `text`  | `string`   | None    | Beside the picture, or alone at the middle; cut at `labels.maxLength` |

- `currentColor` in the picture is the colour the link is drawn in, `--sfg-link` when the link has no `color`.
- The mark stands upright and shows at every zoom, whatever the switch "Link labels" says. Its text goes when the graph is zoomed far out, as a name with `labelAlways` does. When the name of the link shows too, it stands level under the mark.
- A mark is no control: pointing at it and clicking on it do what they do on the link.
- A shape that cannot be used leaves the text alone; without either there is no mark.
- A mark takes no room in the layout, so marks of links between the same two nodes can cover each other, and so can marks where many links cross.
- 3D shows no marks.

## Levels

The layouts "Layered" and "Radial" put a node in a row or on a ring by its distance in links from a root: the node you focus on, or else one that no link points to. Where your links run the other way, or say nothing about rank, give the nodes a `level`:

```ts
import type { GraphLink, GraphNode } from 'sirdar-force-graph';

export const nodes: GraphNode[] = [
  { id: 'fruit', level: 0 },
  { id: 'apple', level: 1 },
  { id: 'pear', level: 1 },
];
export const links: GraphLink[] = [
  { source: 'apple', target: 'fruit' },
  { source: 'pear', target: 'fruit' },
];
```

`fruit` is now the top row, and in the middle in "Radial".

- As soon as one node on screen has a `level`, the levels are the only rule. Links, roots and the focused node no longer count for rows and rings.
- A node without a `level` then comes after the last one: in the lowest row, or on the outermost ring.
- Only the order counts. Levels that no node on screen has take no room.
- `level` does nothing in the layouts "Force" and "Grouped", nor in 3D.

The layout menu describes the two layouts by steps from the root nodes, which is then no longer true. Say what your levels mean instead:

```ts
export const settings = {
  texts: {
    layoutLayeredLine: 'Rows from the top, from the general to the special.',
    layoutRadialLine: 'Rings from the middle, from the general to the special.',
  },
};
```

## Many nodes

A graph with several hundred nodes on screen is hard to read. With a limit it shows the first of them, and people go on from there:

```ts
import { createForceGraph } from 'sirdar-force-graph';

const nodes = Array.from({ length: 50 }, (_, i) => ({ id: `n${i}` }));
const links = nodes.slice(1).map(({ id }) => ({ source: 'n0', target: id }));

const graph = createForceGraph(document.querySelector('#graph')!, {
  nodes,
  links,
  settings: { sliders: { limit: { normal: 20 } } },
});
graph.state().limit; // { nodes: 20, over: 30 }
```

**Who is shown.** The focused node first, then the nodes that an expansion or "Show it" has brought in, the last first, then the others in the order in which you give them. So give the most important ones first.

**When it is decided.** Anew when the data, the order of the nodes, your filter, the limit or the focus changes, and when all is brought back. A node that is collapsed, hidden or removed lets no other in; the room it leaves is there for the next expansion.

**What is left out** is counted in `state().limit.over`, and each such node has the reason "Over the limit" in `node(id).reasons`. Search finds it, and "Show it" shows it: when there is no room, the last node in the order gives way.

**In React** the row at the top tells how many of how many nodes are shown, and the settings have a slider "Node limit", with the range and steps of `sliders.limit`. It shows the number itself, and the graph changes when the slider is let go. `sliders.limit.normal` alone turns the limit on; without it there is neither limit nor slider. "Reset layout" leaves the limit as it is.

**An expansion that would pass the limit asks first.** `ForceGraph` puts the question in the middle of the graph. Nothing changes until it is answered.

To ask in your own way, set `limitQuestion` to `false`. That is also how it is without React. `state().expansion` holds the `node`, how many nodes it `adds`, how many of them have room (`fits`) and how many it `hides` for that. You answer with `answerExpansion`:

```ts
import type { ForceGraphHandle } from 'sirdar-force-graph';

export function ask(graph: ForceGraphHandle) {
  const { expansion } = graph.state();
  if (expansion === null) return;
  const { node, adds, fits, hides } = expansion;
  const name = node.label ?? node.id;
  // Nothing can make way, so there is only the news to tell.
  if (fits === 0) {
    graph.answerExpansion('cancel');
    alert(`${name}: there is no room for ${adds} more.`);
    return;
  }
  const room = hides === 0 ? 'Add' : `Hide ${hides} to add`;
  const yes = confirm(`${name}: ${adds} more. ${room} ${fits}?`);
  graph.answerExpansion(yes ? 'makeRoom' : 'cancel');
}
```

| Answer       | Does                                                                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'makeRoom'` | Hides nodes with a single link, as many as are needed and the last first, and brings in the neighbours that have room. "Bring all back" brings back what the limit allows. When `fits` is 0 it does nothing |
| `'focus'`    | Focuses on the node instead, within the limit. The built-in question offers it when `menu` has `focus`                                                                                                      |
| `'cancel'`   | Nothing                                                                                                                                                                                                     |

The question goes by itself at a press or a wheel turn on the graph, at new data, a changed filter or limit and at any other action on the view.

`setLimit(nodes)` changes the limit. Only the setting switches it on and off, and "Reset layout" leaves it.

## Several selected nodes

One node is selected at a time, unless you allow more:

```ts
const graph = createForceGraph(element, {
  nodes,
  links,
  settings: { selection: { max: 5 } },
  onSelect: (node, selected) => showDetails(selected),
});
graph.selectNodes(['oven', 'mixer']);
graph.state().selected; // the oven, then the mixer
graph.state().selection; // the mixer
```

`selection.max` is a whole number from 1. Anything else, `Infinity` included, counts as 1.

**With the mouse**, a click with Shift adds a node to the selection, or takes it out; on the background it does nothing. A plain click selects the node alone. Drag one of several selected nodes, and all of them move by the same distance, pinned ones too; the drop pins each, and Escape puts all back. A node that is not selected moves alone. In 3D they move in the plane that faces you, and a drag with Shift pans, also from a node.

**What is selected** is in `state().selected`, in the order chosen. `selection` is the last of them, and so means what it does with one node. `onSelect` gets both, each time the list is another. The array is a new one in each new state, so compare what is in it, or use `onSelect`. `select(id)` selects the node alone.

**`selectNodes(ids)`** replaces the selection, and an empty list clears it. Ids of nodes that are unknown or not shown are passed over. When more than `selection.max` are left, the selection stays as it was, and `state().notice` tells it for 3 seconds: `{ kind: 'selectionFull', max }`. `ForceGraph` shows it in the row at the top. A `selection.max` that you lower takes no node out.

**A node that is no longer shown leaves the selection**, whether it is hidden, removed, outside a focus, filtered out or over the limit, and it does not come back by itself. A node that you `select` while it is not shown is selected alone, until it has been shown and goes again. With `selection.max` at 1 the selected node stays, shown or not.

**The menu** acts on the one node it was opened for. For a menu of your own, `onNodeMenu` tells by `inSelection` whether the node is one of two or more selected.

## Reference

### Nodes

| Attribute     | Type                               | Default       | Meaning                                                                                                                          |
| ------------- | ---------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `string`                           | Required      | Unique among the nodes                                                                                                           |
| `label`       | `string`                           | The `id`      | The text under the node                                                                                                          |
| `size`        | `number`                           | `8`           | The radius of a circle in px at 100 % zoom. A square has the area of that circle; a picture or mesh reaches as far as its radius |
| `color`       | `string`                           | `--sfg-node`  | The fill of a circle, square, sphere or cube, and of a picture or mesh that asks for it; see [Colours](#colours)                 |
| `shape`       | `'circle'`, `'square'`, `SvgShape` | `'circle'`    | An `SvgShape` is a picture made with `svgShape`; see [Pictures and 3D forms](#pictures-and-3d-forms)                             |
| `shape3D`     | `'sphere'`, `'cube'`, `GraphMesh`  | From `shape`  | The form in 3D. Without it a circle becomes a sphere, a square a cube and a picture a tile                                       |
| `pattern`     | `'none'`, `'dot'`, `'hatch'`       | `'none'`      | On top of `color`, and only where that is drawn; for those who do not tell colours apart                                         |
| `border`      | `NodeBorder`                       | None          | A line inside the edge of a circle or square in 2D; see below                                                                    |
| `group`       | `string`                           | None          | The cluster of the node in the layout "Grouped", and nothing else                                                                |
| `level`       | `number`                           | None          | The row or ring of the node in the layouts "Layered" and "Radial", a whole number from 0; see [Levels](#levels)                  |
| `image`       | `NodeImage`                        | None          | A picture inside the edge of the node, in 2D; see [Images](#images)                                                              |
| `searchTerms` | `string[]`                         | None          | More texts that the search finds the node by; never displayed                                                                    |
| `caption`     | `string`                           | None          | A word or two on what the node is, in the search result                                                                          |
| `description` | `string`                           | The `caption` | Spoken after the label; `''` adds nothing                                                                                        |

A `border` has the members of the next table. It lies wholly inside the edge, so the node is no bigger for it and nothing else moves, and it is drawn over the fill and the pattern. A picture has the lines of its SVG instead, and spheres, cubes, tiles and meshes have no border: there `border` does nothing. `border: {}` is a line of 1 px.

| Member  | Type                  | Default      | Meaning                                                                       |
| ------- | --------------------- | ------------ | ----------------------------------------------------------------------------- |
| `color` | `string`              | `--sfg-text` | Any CSS colour; see [Colours](#colours)                                       |
| `width` | `number`              | `1`          | In px at 100 % zoom, at most `size`; `0` is no border                         |
| `line`  | `'solid'`, `'dashed'` | `'solid'`    | Dashes grow with `width` and are fitted, so that they go round without a seam |

`svgShape(text)` gives an `SvgShape`. What is inside one is not part of the interface and can change. The attributes of a `GraphMesh` are under [A mesh](#a-mesh).

### Links

| Attribute     | Type                  | Default      | Meaning                                                                                                                  |
| ------------- | --------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `source`      | `string`              | Required     | The `id` of the node it comes from                                                                                       |
| `target`      | `string`              | Required     | The `id` of the node with the arrowhead                                                                                  |
| `id`          | `string`              | Made up      | Unique among the links; needed only when you want to tell equal links apart                                              |
| `label`       | `string`              | None         | The name of the link                                                                                                     |
| `line`        | `'solid'`, `'dashed'` | `'solid'`    |                                                                                                                          |
| `arrow`       | `'filled'`, `'open'`  | `'filled'`   |                                                                                                                          |
| `color`       | `string`              | `--sfg-link` | Line and arrowhead                                                                                                       |
| `width`       | `number`              | `1`          | In px                                                                                                                    |
| `weak`        | `boolean`             | `false`      | Does not keep its source in view when a neighbour of it is collapsed, hidden or removed. For links that many nodes share |
| `labelAlways` | `boolean`             | `false`      | The name shows whatever the switch "Link labels" says                                                                    |
| `labelItalic` | `boolean`             | `false`      | The name is in italics                                                                                                   |
| `mark`        | `LinkMark`            | None         | A small picture, a short text or both at the middle of the link, in 2D; see [Marks on links](#marks-on-links)            |

Several links between two nodes, and links from a node to itself, are drawn apart.

### Settings

Every setting is optional by itself, and so is each member of a slider. A value that makes no sense counts as omitted.

| Setting                                                      | Default                                        | Meaning                                                                                                 |
| ------------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `layout.kind`                                                | `'force'`                                      | The layout at the start; also `'layered'`, `'radial'`, `'grouped'`                                      |
| `layout.centrePull`                                          | `0.05`                                         | How strongly nodes are drawn to the middle                                                              |
| `layout.repulsionReach`                                      | `600`                                          | The distance in px beyond which nodes do not push each other                                            |
| `sliders.textSize`                                           | `{ min: 8, max: 36, step: 1 }`                 | The size of the text in the graph, in px; see [Sliders](#sliders) for its `normal`                      |
| `sliders.repulsion`                                          | `{ min: 50, normal: 300, max: 800, step: 50 }` | How strongly nodes push each other away; see [Sliders](#sliders)                                        |
| `sliders.linkDistance`                                       | `{ min: 30, normal: 80, max: 200, step: 10 }`  | The distance in px between linked nodes; see [Sliders](#sliders)                                        |
| `sliders.limit`                                              | `{ min: 100, max: 3000, step: 100 }`           | The most nodes that are shown, in whole numbers from 1; with a `normal` there is a [limit](#many-nodes) |
| `spacing.aroundNode`                                         | `6`                                            | The room in px that a node keeps free around itself                                                     |
| `spacing.minLinkLength`                                      | `40`                                           | The least length of line in px between two linked nodes                                                 |
| `tile.thickness`                                             | `4`                                            | The thickness in px, at 100 % zoom, of the tile that a picture is in 3D                                 |
| `zoom.min`, `zoom.max`                                       | `0.2`, `4`                                     | The range of the zoom; 1 is 100 %                                                                       |
| `zoom.maxFit`                                                | `1.5`                                          | The most that fitting enlarges                                                                          |
| `selection.max`                                              | `1`                                            | The most nodes that can be selected at once; see [Several selected nodes](#several-selected-nodes)      |
| `labels.maxLength`                                           | `24`                                           | The characters after which a text on the graph is cut                                                   |
| `labels.hideLinkNamesBelow`                                  | `0.6`                                          | The zoom below which text is hidden in 2D                                                               |
| `labels.nodes`                                               | `true`                                         | Whether node labels show at the start                                                                   |
| `labels.links`                                               | `false`                                        | Whether link names show at the start                                                                    |
| `insets.top`, `insets.right`, `insets.bottom`, `insets.left` | `0`                                            | Room in px for your own panels over the graph; the cards and "Fit" stay clear of it                     |
| `texts`                                                      | English                                        | See [Texts](#texts)                                                                                     |

### Sliders

Each slider has four members, all in the quantity that it steers, such as px:

- `normal`: the value at the start. It is 1×, and what "Reset layout" returns to.
- `min` and `max`: the two ends.
- `step`: how far one step goes. The steps count from `normal`, both ways, and both ends can be reached.

```ts
const settings = {
  sliders: { linkDistance: { min: 35, normal: 100, max: 400, step: 50 } },
};
```

This slider starts at 100, which it shows as 1×. Upwards come 150, shown as 1.5×, 200 and so on to 400, and downwards 50 and then 35.

- What you leave out has its default. A range reaches out to a `normal` that you give outside it.
- When `min` is not below `max`, both have their defaults.
- Another `normal` in `update` replaces what the user has chosen. Another range alone does not, but takes a value outside it to its nearest end.
- `setTextSize`, `setLinkDistance` and `setRepulsion` take a value to the nearest step. `setLimit` takes any whole number from 1.
- `state().normal` tells what 1× is.
- The text `factor` writes the factor.

**The size of the text.** "Text size" sets node labels, link names and the texts of [marks on links](#marks-on-links), in 2D and 3D alike. In 2D it is px at 100 % zoom and follows the zoom, in 3D it is px on the screen. Menus, cards, messages and tooltips keep their size.

- 1× is what `--sfg-font-size` gives, which is 12 px when you do not set it. With the variable at `1rem`, usually 16 px, the slider stands at 1× and the text is 16 px. `sliders.textSize.normal` goes before the variable.
- Until someone has chosen a size, the text follows the variable. A chosen size stays when the variable changes, until "Reset layout" or another `normal`.
- Nothing tells the graph that the variable has changed. The text follows at once, but 1× only at the next `update`, `open`, `setTextSize` or `resetLayout`. In React each render of `ForceGraph` is enough.
- Another size moves neither the nodes nor the view, so large labels can cover each other. The next "Fit" takes them in.

### Options and props

For `createForceGraph` and `ForceGraph` alike:

| Name            | Default                                             | Meaning                                                                                             |
| --------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `nodes`         | Required                                            |                                                                                                     |
| `links`         | Required                                            |                                                                                                     |
| `settings`      | See above                                           |                                                                                                     |
| `status`        | `'ready'`                                           | `'waiting'` or `'unavailable'` until there is data; counts until it is `'ready'` for the first time |
| `menu`          | `['focus', 'expand', 'collapse', 'hide', 'remove']` | What people can do with a node, in the menu and by keys; `false` for nothing                        |
| `load3D`        | None                                                | Loads 3D; without it there is none                                                                  |
| `isVisible`     | All                                                 | `(node) => boolean`: whether the node may be shown                                                  |
| `isLinkVisible` | All                                                 | `(link) => boolean`                                                                                 |
| `whyHidden`     | "Filtered out"                                      | `(node) => string[]`: your reasons, for a node that `isVisible` keeps away                          |
| `nodeTooltip`   | Label, number of links, "Pinned"                    | `(node, { links, pinned }) => content`; `null` or `''` for no tooltip                               |
| `linkTooltip`   | Name, or its two ends                               | `(link, { source, target }) => content`                                                             |
| `onSelect`      | None                                                | `(node or null, selected)`: the selection is another; see [several](#several-selected-nodes)        |
| `onReveal`      | None                                                | `(node)`: "Show it" was pressed for a node that `isVisible` keeps away                              |
| `onNodeMenu`    | None                                                | `(node, { x, y }, { inSelection })`: the menu of a node was asked for, at a point of the window     |
| `onChange`      | None                                                | `(state)`: the state is another                                                                     |

A tooltip's content is a text or an `Element`; with React, anything that renders.

Only for `createForceGraph`:

| Name     | Default       | Meaning                                          |
| -------- | ------------- | ------------------------------------------------ |
| `onFail` | `reportError` | `(error)`: the graph has failed and is destroyed |

Only for `ForceGraph`, which hands a failure to your error boundary instead:

| Name              | Default                                              | Meaning                                                                                                                                   |
| ----------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `className`       | None                                                 | Added to the outer element                                                                                                                |
| `controls`        | `['zoom', 'fit', 'pin', '3d', 'settings', 'layout']` | The buttons at the bottom right; `false` for none                                                                                         |
| `search`          | `{ onChoose: 'highlight' }`                          | What choosing a result does: `'highlight'` marks and centres the node, `'focus'` shows it with its neighbours; `false` for no search card |
| `nodeMenu`        | `true`                                               | `false`: no menu on a node; the keys stay                                                                                                 |
| `statusRow`       | `true`                                               | The row at the top about focus, the node limit, hidden and removed nodes                                                                  |
| `limitQuestion`   | `true`                                               | The question before an expansion passes the [node limit](#many-nodes); `false`: you answer `state().expansion` yourself                   |
| `gestureHint`     | `true`                                               | The hint in 3D that names the gestures, until the first use; its size is [`--sfg-hint-size`](#css-variables)                              |
| `message`         | Built in                                             | In the middle, in place of "There are no nodes."; `null` or `false` for none                                                              |
| `placeholder`     | None                                                 | In the middle until the graph is drawn                                                                                                    |
| `notLoadedAction` | None                                                 | `{ label, onPress }`: a button in the notice that 3D could not be loaded                                                                  |
| `children`        | None                                                 | Your own content over the graph                                                                                                           |
| `ref`             | None                                                 | Gets the handle with the [commands](#commands); `null` until the graph is made                                                            |

### Commands

On what `createForceGraph` returns and on the `ref` of `ForceGraph`. A command with an unknown id, or one that does not apply, does nothing. You may take a command off the object and pass it on.

| Command                                                       | Does                                                                                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `state()`                                                     | The [state](#state)                                                                                                        |
| `node(id)`                                                    | One node: `node`, `shown`, `reasons`, `canShow`, `pinned`, `links`, `unavailable`, `color`, `pattern`; `null` when unknown |
| `settings()`                                                  | The settings in force                                                                                                      |
| `search(text, limit)`                                         | `{ matches, total }`; at most `50` matches unless `limit` says else                                                        |
| `subscribe(listener)`                                         | Calls the listener at each change; returns the function that ends it                                                       |
| `select(id)`, `highlight(id)`                                 | Marks a node; `null` clears. A highlight dims everything else                                                              |
| `selectNodes(ids)`                                            | Selects these nodes in place of the others; see [Several selected nodes](#several-selected-nodes)                          |
| `centre(id)`                                                  | Moves the view to a node that is shown                                                                                     |
| `focus(id)`                                                   | Shows only the node and its neighbours                                                                                     |
| `showFullGraph()`                                             | Ends a focus                                                                                                               |
| `expand(id)`                                                  | Shows all neighbours of the node                                                                                           |
| `answerExpansion(answer)`                                     | Answers an expansion that would pass the [node limit](#many-nodes): `'makeRoom'`, `'focus'` or `'cancel'`                  |
| `collapse(id)`                                                | Hides the neighbours that link to nothing else                                                                             |
| `hide(id)`                                                    | Hides the node and those neighbours, until a neighbour is expanded                                                         |
| `remove(id)`                                                  | Removes the node and hides those neighbours, until all are brought back                                                    |
| `bringAllBack()`                                              | Brings back every hidden and removed node                                                                                  |
| `show(id, { focus })`                                         | "Show it": undoes what keeps the node out of view; with `focus: true` then focuses on it                                   |
| `pin(id)`                                                     | Pins a shown node where it stands, in the mode in view, as if it had been dropped there; nothing until the graph is drawn  |
| `unpin(id)`, `unpinAll()`                                     | Releases pins, in the mode in view                                                                                         |
| `zoomIn()`, `zoomOut()`, `fit()`, `centreView()`              | Moves the camera                                                                                                           |
| `setLayout(kind)`, `resetLayout()`                            | Changes the layout, or arranges it again with the slider values of the start; both release the pins of 2D                  |
| `setLinkDistance(value, final)`, `setRepulsion(value, final)` | Two [sliders](#sliders); `final` is `true` when omitted, `false` while one moves                                           |
| `setTextSize(value, final)`                                   | The [size of the text](#sliders) in px; `final` changes nothing                                                            |
| `setLimit(nodes)`                                             | Changes the [node limit](#many-nodes); nothing without one in force                                                        |
| `setNodeLabels(on)`, `setLinkLabels(on)`                      | The two switches                                                                                                           |
| `switchTo('2d')`, `switchTo('3d')`                            | Changes the mode                                                                                                           |
| `dismissNotice3D()`                                           | Takes away the notice about 3D                                                                                             |
| `open(part)`, `close(kind)`                                   | What is open over the graph: `{ kind: 'menu', node, at }`, or the kind `'layout'`, `'settings'` or `'search'`              |
| `reserve({ top, right, bottom, left })`                       | Room in px that your own cards take, inside the insets. `ForceGraph` uses it for its own cards                             |
| `takeFocus()`                                                 | Puts keyboard focus on the graph                                                                                           |

Call `pin` in the same task as `expand`, `update` or a new layout, and the node is pinned where the new arrangement starts, not where it would end.

Only on what `createForceGraph` returns:

| Command           | Does                                                           |
| ----------------- | -------------------------------------------------------------- |
| `update(changes)` | Replaces the options given; `undefined` returns to the default |
| `destroy()`       | Ends the graph and leaves the element as it was                |

### State

A snapshot that cannot be altered. It stays the same object until something changes.

| Member                      | Holds                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `status`                    | `'ready'`, `'waiting'` or `'unavailable'`                                                                                  |
| `drawn`                     | Whether the graph is on screen                                                                                             |
| `selection`, `highlight`    | The node, or `null`                                                                                                        |
| `selected`                  | [Every selected node](#several-selected-nodes), in the order chosen; `selection` is the last                               |
| `focus`                     | `null`, or `node`, `away` (why the node is not shown itself), `hasNeighbours` and `filteredMembers`                        |
| `nodes`, `links`            | `{ shown, all }`                                                                                                           |
| `hidden`, `removed`         | How many nodes                                                                                                             |
| `limit`                     | `{ nodes, over }`: the node limit and how many nodes it leaves out; `null` without one                                     |
| `expansion`                 | `{ node, adds, fits, hides }` while an [expansion waits](#many-nodes) for an answer, or `null`                             |
| `message`                   | `'noNodes'`, `'nothingShown'` or `null`                                                                                    |
| `anyPinned`                 | In the mode in view                                                                                                        |
| `layout`                    | The layout in use                                                                                                          |
| `linkDistance`, `repulsion` | The values of the sliders                                                                                                  |
| `textSize`                  | The size of the text in the graph, in px                                                                                   |
| `normal`                    | What 1× of the [sliders](#sliders) is: `{ textSize, linkDistance, repulsion }`                                             |
| `nodeLabels`, `linkLabels`  | Whether the switches are on                                                                                                |
| `zoom`                      | `{ atMin, atMax }`                                                                                                         |
| `mode`                      | `'2d'`, `'loading'` or `'3d'`                                                                                              |
| `can3D`, `used3D`           | Whether `load3D` is given; whether 3D has been used                                                                        |
| `notice3D`                  | `'noWebGL'`, `'notLoaded'`, `'lost'` or `null`                                                                             |
| `notice`                    | For 3 seconds, why nothing changed: `{ seq, kind }` with `away` for `'expanded'`, `max` for `'selectionFull'`; else `null` |
| `open`                      | What is open over the graph, or `null`                                                                                     |
| `ignored`                   | `{ nodes, links }` that could not be used                                                                                  |

### Texts

Everything the graph displays or speaks is a key of `settings.texts`, English when omitted. A text with a name or a number in it is a function, for example `focusedOn: (name) => ...`.

**The graph**

| Key             | Default                                                            |
| --------------- | ------------------------------------------------------------------ |
| `graphName`     | Graph                                                              |
| `graphName3D`   | `graphName` and ", 3D"                                             |
| `keys`          | Describes the keys of the 2D graph: `(actions, hasMenu) => string` |
| `keys3D`        | The same for the 3D graph: `(actions, hasMenu) => string`          |
| `pinnedSpoken`  | pinned                                                             |
| `pickedUp`      | Picked up {name}                                                   |
| `dropped`       | Dropped {name}, pinned                                             |
| `moveCancelled` | Move cancelled                                                     |
| `shown3D`       | 3D graph shown                                                     |
| `shown2D`       | 2D graph shown                                                     |
| `noSelection`   | No node is selected. Search for one first.                         |
| `notInView`     | {name} is not shown.                                               |
| `linkCount`     | {count} links; for 1: 1 link; for 0: No links                      |
| `pinned`        | Pinned                                                             |
| `linkEnds`      | {source} → {target}                                                |

**Actions and the node menu**

| Key                     | Default                                    |
| ----------------------- | ------------------------------------------ |
| `menuName`              | Actions for {name}                         |
| `removeKey`             | Del                                        |
| `focus`                 | Focus                                      |
| `focusLine`             | Show only this node and its neighbours.    |
| `expand`                | Expand                                     |
| `expandLine`            | Show all its neighbours.                   |
| `collapse`              | Collapse                                   |
| `collapseLine`          | Hide neighbours that link to nothing else. |
| `hide`                  | Hide                                       |
| `hideLine`              | Until a neighbour is expanded.             |
| `remove`                | Remove                                     |
| `removeLine`            | Until all are brought back.                |
| `noNeighbours`          | No neighbours.                             |
| `allNeighboursShown`    | All neighbours are shown.                  |
| `noNeighbourToCollapse` | No neighbour to collapse.                  |

**Status row and messages**

| Key                       | Default                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `statusName`              | Status                                                                                                              |
| `focusedOn`               | Focused on {name}                                                                                                   |
| `showFullGraph`           | Show full graph                                                                                                     |
| `rootRemoved`             | (removed)                                                                                                           |
| `rootHidden`              | (hidden)                                                                                                            |
| `rootFiltered`            | (filtered out)                                                                                                      |
| `rootAlone`               | no neighbours                                                                                                       |
| `membersFiltered`         | {count} filtered out                                                                                                |
| `hiddenCount`             | {count} hidden                                                                                                      |
| `removedCount`            | {count} removed                                                                                                     |
| `bringAllBack`            | Bring all back                                                                                                      |
| `allShownNotice`          | All neighbours are shown                                                                                            |
| `neighboursAwayNotice`    | {count} neighbours are not shown: filtered out or removed; for 1: 1 neighbour is not shown: filtered out or removed |
| `nothingToCollapseNotice` | No neighbour to collapse                                                                                            |
| `selectionFullNotice`     | At most {max} nodes can be selected; for 1: At most 1 node can be selected                                          |
| `noNodes`                 | There are no nodes.                                                                                                 |
| `nothingShown`            | Nothing to show for the current selection.                                                                          |

**Why a node is not shown**

| Key                | Default      |
| ------------------ | ------------ |
| `reasonRemoved`    | Removed      |
| `reasonNotInFocus` | Not in focus |
| `reasonFiltered`   | Filtered out |
| `reasonHidden`     | Hidden       |

**Search**

| Key             | Default                                                   |
| --------------- | --------------------------------------------------------- |
| `searchName`    | Search                                                    |
| `searchNodes`   | Search nodes                                              |
| `clearSearch`   | Clear search                                              |
| `searchResults` | Search results                                            |
| `noMatches`     | No nodes match.                                           |
| `moreResults`   | {count} more. Type more to narrow.                        |
| `shownCounts`   | {nodes} of {allNodes} nodes · {links} of {allLinks} links |
| `isRemoved`     | {name} is removed. "Bring all back" brings it back.       |
| `isNotShown`    | {name} is not shown:                                      |
| `showIt`        | Show it                                                   |

**Controls, settings and layouts**

| Key                 | Default                                                    |
| ------------------- | ---------------------------------------------------------- |
| `controlsName`      | Settings and view                                          |
| `viewControls`      | View controls                                              |
| `zoomIn`            | Zoom in                                                    |
| `zoomOut`           | Zoom out                                                   |
| `atMaxZoom`         | At the largest zoom                                        |
| `atMinZoom`         | At the smallest zoom                                       |
| `fit`               | Fit                                                        |
| `centreView`        | Centre view                                                |
| `noneShown`         | No node is shown                                           |
| `unpinAll`          | Unpin all                                                  |
| `nonePinned`        | No node is pinned                                          |
| `view3D`            | 3D view                                                    |
| `loading3DNote`     | Loading 3D. Press again to stay in 2D.                     |
| `settings`          | Settings                                                   |
| `layoutButton`      | Layout: {name}                                             |
| `only2D`            | For the 2D graph only: 3D has the force layout             |
| `nodeLabels`        | Node labels                                                |
| `linkLabels`        | Link labels                                                |
| `textSize`          | Text size                                                  |
| `linkDistance`      | Link distance                                              |
| `repulsion`         | Repulsion                                                  |
| `layout`            | Layout                                                     |
| `layoutForce`       | Force                                                      |
| `layoutForceLine`   | Nodes settle freely around their links.                    |
| `layoutLayered`     | Layered                                                    |
| `layoutLayeredLine` | Rows from the top, one per step from the root nodes.       |
| `layoutRadial`      | Radial                                                     |
| `layoutRadialLine`  | Rings around the centre, one per step from the root nodes. |
| `layoutGrouped`     | Grouped                                                    |
| `layoutGroupedLine` | One cluster for each group.                                |
| `resetLayout`       | Reset layout                                               |
| `resetLayoutLine`   | Arrange again and release all pins.                        |
| `factor`            | {value}×, with two decimals at most                        |

**The node limit**

| Key                 | Default                                             |
| ------------------- | --------------------------------------------------- |
| `reasonLimit`       | Over the limit                                      |
| `limitCount`        | Limit: {shown} of {all} nodes                       |
| `nodeLimit`         | Node limit                                          |
| `limitQuestion`     | Expand {name}?                                      |
| `limitAdds`         | This adds {count} nodes, past the limit of {limit}. |
| `limitRoomFor`      | Only {count} of them find room.                     |
| `limitMakeRoom`     | Make room                                           |
| `limitMakeRoomLine` | Hides {count} nodes with a single link.             |
| `limitNoRoom`       | No node can make way.                               |
| `limitFocus`        | Focus on the node instead                           |
| `limitCancel`       | Cancel                                              |

**3D**

| Key         | Default                                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `loading3D` | Loading 3D…                                                                                                                                  |
| `noWebGL`   | This browser offers no 3D graphics (WebGL 2), so the graph stays in 2D. Everything else works as usual.                                      |
| `notLoaded` | 3D could not be loaded, so the graph stays in 2D. Reload the page to try again.                                                              |
| `lost`      | The 3D drawing stopped working, so the graph is back in 2D. You can switch to 3D again.                                                      |
| `dismiss`   | Dismiss message                                                                                                                              |
| `gestures`  | Drag to turn · Drag a node to move it<br>Shift-drag or two fingers: pan · Scroll or pinch: zoom<br>Right-click or long press a node for menu |

### CSS variables

Set them on the graph, or on anything around it:

```css
.my-page {
  --sfg-background: #fbfaf8;
  --sfg-accent: #0f766e;
}
```

| Variable                 | Default                                                               | Used for                                                |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------- |
| `--sfg-background`       | `#ffffff`                                                             | Behind the graph; rims and outlines                     |
| `--sfg-text`             | `#2f3437`                                                             | Node labels; text and icons of the cards                |
| `--sfg-font-size`        | `0.75rem`                                                             | Text in the graph; 1× of its [slider](#sliders)         |
| `--sfg-hint-size`        | `1.5rem`                                                              | The hint about gestures in 3D                           |
| `--sfg-node`             | `#8a8883`                                                             | A circle, square, sphere or cube without `color`        |
| `--sfg-link`             | `#8a8883`                                                             | A link without `color`                                  |
| `--sfg-ring`             | `#111111`                                                             | The rings of selection and highlight; the mark of a pin |
| `--sfg-dimmed`           | `35%`                                                                 | How much is left of what a highlight dims               |
| `--sfg-muted`            | `#6b6a66`                                                             | Link names, secondary text                              |
| `--sfg-surface`          | `#ffffff`                                                             | Popover, menu, list, message                            |
| `--sfg-strong`           | `#111111`                                                             | Headings, tooltip                                       |
| `--sfg-radius-control`   | `8px`                                                                 | Corners of buttons, fields, rows and the tooltip        |
| `--sfg-focus`            | `--sfg-accent`                                                        | The outline of keyboard focus                           |
| `--sfg-card`             | `--sfg-surface` at 94 %                                               | The floating cards                                      |
| `--sfg-hover`            | `#f7f6f3`                                                             | A row or button under the pointer                       |
| `--sfg-border`           | `#eaeaea`                                                             | Borders of cards and menus                              |
| `--sfg-border-strong`    | `#d9d8d4`                                                             | Borders of buttons with words                           |
| `--sfg-accent`           | `#4338ca`                                                             | Switches, sliders, the current row                      |
| `--sfg-accent-hover`     | `#3730a3`                                                             | The same under the pointer                              |
| `--sfg-accent-tint`      | `#eeeffb`                                                             | Behind the current row                                  |
| `--sfg-badge-background` | `#f1f1ef`                                                             | Pills                                                   |
| `--sfg-badge-text`       | `#5a5955`                                                             | Text in pills                                           |
| `--sfg-shadow`           | `0 6px 20px rgba(17, 17, 17, 0.08), 0 1px 3px rgba(17, 17, 17, 0.06)` | Cards and menus                                         |
| `--sfg-radius-card`      | `12px`                                                                | Corners of cards and menus                              |

There is no dark theme of its own; set the variables. Class names inside the graph are not part of the interface and can change.

## Colours

A colour of a node or link is any CSS colour the browser knows: `#3e6fa3`, `teal`, `rgb(62 111 163)`, `oklch(0.6 0.1 250)`. These count as omitted, since a browser could fetch something for them or read a value from elsewhere: a text with `var(`, `url(`, `env(`, `attr(`, `if(` or a backslash. To colour nodes by a CSS variable of yours, read its value first. The `--sfg-` variables themselves may refer to other variables. The same holds for the `color` of a mesh or of a part of one, and for the colours in an SVG: there a `fill` or `stroke` that does not count is black, and a `color` that does not count leaves the inherited one.

## Your own content

- `children` lie over the graph and its cards, and under menus and tooltips. They do not cover the pointer between them. They come before the graph in tab order, as a toolbar should. Set `insets` to the room they take.
- `placeholder` and a `message` that is an element stand bare in the middle, without a card or role of ours. A `message` that is a text gets a card.
- To replace a part, turn it off, build your own from state and commands, and tell the graph with `reserve` how much room it takes. Everything the built-in parts do goes through the same commands.

## Keyboard and pointer

| Pointer                        | 2D                   | 3D                   |
| ------------------------------ | -------------------- | -------------------- |
| Click on a node                | Selects              | Selects              |
| Click on the background        | Clears the selection | Clears the selection |
| Shift + click on a node        | Adds or takes out    | Adds or takes out    |
| Double-click on a node         | Expands              | Expands              |
| Right-click on a node          | Opens its menu       | Opens its menu       |
| Drag a node                    | Moves and pins it    | Moves and pins it    |
| Drag the background            | Pans                 | Turns                |
| Shift + drag, or middle button | -                    | Pans                 |
| Wheel                          | Zooms at the pointer | Zooms at the pointer |

Shift + click adds to the selection only where [several nodes can be selected](#several-selected-nodes); otherwise it is a plain click.

**By finger**, one finger is the mouse and two are the mouse with Shift:

| Fingers                     | 2D                         | 3D             |
| --------------------------- | -------------------------- | -------------- |
| Tap, double tap             | As a click, a double-click | The same       |
| Long press on a node        | Opens its menu             | The same       |
| Drag a node                 | Moves and pins it          | The same       |
| Drag the background         | Pans                       | Turns          |
| Tap a node with two fingers | As Shift + click           | The same       |
| Move two fingers            | Pans and zooms             | Pans and zooms |

A finger on the graph does not scroll the page, so leave room beside the graph where the page is to be scrolled. What a mouse shows by resting on something, a finger does not reach: the tooltips of nodes and links, the names of the icon buttons and the reason why one is unavailable. The full name of a node is in its menu.

| Key                   | 2D                                                                                  | 3D, for the selected node |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------- |
| Arrow keys            | Go to the nearest node in that direction                                            | Turn the graph            |
| Enter                 | Selects                                                                             | -                         |
| Menu key, Shift + F10 | Opens the node menu                                                                 | The same                  |
| F, E, C, H            | Focus, expand, collapse, hide                                                       | The same                  |
| Delete, Backspace     | Removes                                                                             | The same                  |
| M                     | Picks the node up: arrow keys move it, Enter drops and pins it, Escape puts it back | The same                  |
| R                     | Unpins                                                                              | The same                  |
| Shift + arrow keys    | Pan                                                                                 | Pan                       |
| +, -, 0               | Zoom in, zoom out, fit                                                              | The same                  |
| Escape                | Clears the highlight, else shows the full graph, else clears the selection          | The same                  |

The graph is one tab stop. In 2D every node is a button for a screen reader; in 3D the nodes are not read out one by one. Those who have asked their system for reduced motion get the graph without movement.

**What needs a mouse or a finger.** The keyboard does what the table above says and nothing more is promised. The [node limit](#many-nodes) and its question, and [several selected nodes](#several-selected-nodes), are made for the mouse and for fingers, or for commands of yours, and `pin(id)` is a command only.

## Environments and limits

- **Browsers.** Made for the current and the previous major version of Chrome, Edge, Firefox and Safari on desktop, with mouse, keyboard or touch screen, and of Safari on iOS and iPadOS and Chrome on Android. The automatic tests run in a simulated page (jsdom), not in these browsers, and we have not tried every version. The gestures have not yet been tried on a real phone or tablet. 3D needs WebGL 2.
- **React** 19 only. **`three`** 0.188 only, since any of its releases may break; other versions are not admitted until they are tried.
- **Modules.** ECMAScript modules with types for strict TypeScript. There is no CommonJS version. The main and the React entry can be imported and rendered on a server; the graph is drawn in the browser.
- **Size of graph.** Made for up to about 1,000 nodes and 5,000 links. An automatic test draws and filters 3,000 nodes and 10,000 links, but no speed has been measured. Beyond that nothing is promised and nothing is blocked. The reason is that 2D uses at least one SVG element for each node and link, which is also what makes nodes reachable for a screen reader.
- **Pictures and meshes.** Made for up to 20 different SVG shapes in a graph, each of at most 5 forms and 2,000 characters, and up to 20 different meshes, each of at most 1,000 triangles, those of all its parts together. Any number of nodes may share one. Each object counts, also one that is equal to another or differs only in a colour written in it. More and richer ones work, but nothing is promised about speed, and none has been measured.
- **Weight**, minified and with gzip, for 0.1.0: main and React entry with D3, without React, 72 kB, or 79 kB in an application that imports `svgShape`; the 3D entry with `three`, loaded only when asked for, 175 kB; the style sheet 5 kB. `npm run check:package` measures all but the style sheet.
- **Content security policy.** Works where only scripts and styles from the page's own origin are allowed. It needs no exception, unless you give nodes [images](#images): `img-src` then has to allow those.
- **Privacy.** It makes no request of its own; the browser fetches the [images](#images) that you give nodes, only for nodes that are shown, in 2D or while 3D is in view, and nothing else. It sets no cookie, stores nothing and has no telemetry. Your data stays in memory.

## Development

```sh
npm ci
npm run dev              # the example, on http://localhost:5180
npm test
npm run build
npm run check:package    # what would be packed: files, imports, types, weight
```

The example, [`examples/sirdarstore`](examples/sirdarstore), is a small application with its own colours, filter and line of text. A second page, `/additions.html`, shows icons with lines, borders, pins by command, images, marks on links, levels, the node limit, several selected nodes and meshes, with what to try written beside each. The example is not in the published package.

Versions follow Semantic Versioning. Before 1.0.0 a breaking change raises the minor version and is marked in the [changelog](CHANGELOG.md).

More: [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD-PARTY-NOTICES.md)

Licensed under the [Apache License 2.0](LICENSE). The libraries it uses are not part of the package; an application that bundles them takes their notices from their own packages.
