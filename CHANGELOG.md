# Changelog

Versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0 a breaking change raises the minor version and is marked **Breaking**.

What counts as the public interface: the exported names and types, attributes, settings, props, commands, state, text keys and CSS variables with their defaults, and the keyboard keys. Class names, the elements in the page, the exact places of nodes and what is inside an SVG shape do not.

## 0.1.0 (not released yet)

The first version.

- A force-directed graph in 2D as SVG, with three more layouts: layered, radial and grouped.
- Focus, expand, collapse, hide, remove and pin, by pointer, menu, keyboard and command.
- The application's own look for every node and link, its own filter, texts, tooltips and content.
- New data taken over in place, without a jump of the view.
- A React component with search, controls, settings, node menu and status row, each of which can be left out or replaced.
- The same graph in 3D, loaded only when it is asked for.
- An SVG as the shape of a node, and in 3D a tile cut from it, a sphere, a cube or a mesh of your own.
- The strokes of an SVG are drawn as part of its picture in 2D, with their width, dashes, joins and ends; before, they were dropped, so an SVG with strokes looks different now. With `vector-effect="non-scaling-stroke"` a line has the same width at every `size`. In 3D the lines are part of the tile, with their dashes closed.
- The `color` of a node goes into its picture where the SVG says `currentColor`, so that one shape serves every colouring. A mesh without a colour takes the `color` of the node too; before, it was grey.
- A mesh can have several colours: `parts` in place of `triangles`, each with a `color` of its own. The `color` of the node has no effect on such a mesh. `GraphMesh` is now one of two types, `WholeMesh` or `MeshOfParts`, so code that reads its `triangles`, extends it, spreads it with another `color` or uses `Omit` on it has to say which of them it means.
- A circle or square can have a `border` inside its edge, solid or dashed, with a colour and a width of its own; in 2D only. The type `NodeBorder` is new.
- A node can have an `image`, cut to its edge, in 2D only. The browser fetches it from the address you give, for shown nodes: the package makes no request of its own, but a graph with images is no longer without requests. The type `NodeImage` is new.
- A link can carry a `mark` at its middle, a small picture, a short text or both, in 2D only. The type `LinkMark` is new.
- A node can give its `level`, which is its row in the layout "Layered" and its ring in "Radial", in place of the rule by links and roots.
- A limit for how many nodes are shown at once, `sliders.limit.normal`, and a question before an expansion passes it. In React with a slider, the numbers in the status row and the question as a dialog, which `limitQuestion={false}` leaves to the application. A node that the limit leaves out has a reason of the new kind `'limit'`: code that reads the kinds of `HiddenReason` one by one, with a check that none is missing, has to name it to compile.
- `pin(id)` pins a node where it stands, as a drag does where it is dropped.
- Several nodes can be selected at once and moved together, in 2D and 3D. `selection.max` allows it; at 1, the default, all is as with one node. Shift + click adds a node or takes it out, and dragging one of them moves and pins all. `selectNodes(ids)` selects them by command, and `state().selected` lists them. `onSelect` gets that list as a second argument, and `onNodeMenu` gets `{ inSelection }` as a third. There is a notice of the new kind `'selectionFull'`: code that reads the kinds of `GraphNotice` one by one, with a check that none is missing, has to name it to compile, and so has code that reads `away` after ruling out only `'nothingToCollapse'`. `selected` is a new member of `GraphState`, so code that makes a state of its own, as in a test, has to give it.
- The graph is worked by finger too, in 2D and 3D: one finger does what the mouse does, two what the mouse does with Shift, and two that move pan and zoom. A long press on a node opens its menu. A finger on the graph does not scroll the page, and it does not reach what tooltips show. There is no setting for it. The default of the text `gestures` names the fingers as well.
- The user sets the size of the text in the graph, in 2D and 3D, with the new slider "Text size", and an application with `setTextSize`. It moves neither nodes nor the view. 1× is `sliders.textSize.normal`, or else what `--sfg-font-size` gives; until a size is chosen the text follows the variable, as before. The text `textSize` is new. "Fit" now counts the height of the labels at their size, so with another `--sfg-font-size` than 12 px it leaves a little more or less room than before.
- **Breaking:** a slider is set in one place, `sliders`, by `min`, `normal`, `max` and `step`, each optional by itself. `normal` is the start, 1× and what "Reset layout" returns to, and the steps count from it. The settings it replaces are gone: the types refuse them, and at run time they have no effect. An application has to move their values:

  | Before                          | Now                                          |
  | ------------------------------- | -------------------------------------------- |
  | `layout: { linkDistance: 160 }` | `sliders: { linkDistance: { normal: 160 } }` |
  | `layout: { repulsion: 300 }`    | `sliders: { repulsion: { normal: 300 } }`    |
  | `limit: { nodes: 20 }`          | `sliders: { limit: { normal: 20 } }`         |

  `limit` is gone from `settings()` as well, where the start is now `sliders.limit.normal`, and the type `SliderRange` has the member `normal`. A range no longer has to be given whole. A repulsion of 0 at the start is no longer possible, since 0 has no factor. The sliders show factors, such as 1.5×, in place of the value, but for "Node limit", which shows its number; the new text `factor` writes them. `normal` and `textSize` are new members of `GraphState`, so code that makes a state of its own, as in a test, has to give them.

- The hint about gestures in 3D can be left out with `gestureHint={false}`, and the size of its text is the new variable `--sfg-hint-size`. It is smaller than before: `1.5rem` by default, where it was fixed at `3rem`. The tooltip of "3D view" names the gestures as before, with the hint or without it.
