# Changelog

Versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0 a breaking change raises the minor version and is marked **Breaking**.

What counts as the public interface: the exported names and types, attributes, settings, props, commands, state, text keys and CSS variables with their defaults, and the keyboard keys. Class names, the elements in the page and the exact places of nodes do not.

## 0.1.0 (not released yet)

The first version.

- A force-directed graph in 2D as SVG, with three more layouts: layered, radial and grouped.
- Focus, expand, collapse, hide, remove and pin, by pointer, menu, keyboard and command.
- The application's own look for every node and link, its own filter, texts, tooltips and content.
- New data taken over in place, without a jump of the view.
- A React component with search, controls, settings, node menu and status row, each of which can be left out or replaced.
- The same graph in 3D, loaded only when it is asked for.
