# Security

## Versions

Corrections are made for the latest released version.

## Reporting a vulnerability

Please report in private, not in a public issue or pull request: use private vulnerability reporting, under "Security" on [the page of the repository](https://github.com/nemegrod/sirdar-force-graph/security). Say which version it concerns, what can happen, and how to make it happen.

## What the package promises

- Labels, texts and other data are put into the page as text, never as markup or script. An element that the application's own tooltip function returns is put in as it is.
- A colour for which a browser could load something counts as omitted.
- The text of an SVG given to `svgShape` is read for forms, their lines and colours only. No element, attribute or text of it gets into the page, and nothing in it is run or loaded. The picture is drawn with elements of the package's own, from the numbers and colours that were read.
- It makes no request, stores nothing and sends nothing.
- It works under a content security policy that allows only scripts and styles from the page's own origin.

A breach of one of these is a vulnerability.
