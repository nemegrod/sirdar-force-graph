# Security

## Versions

Corrections are made for the latest released version.

## Reporting a vulnerability

Please report in private, not in a public issue or pull request: use private vulnerability reporting, under "Security" on [the page of the repository](https://github.com/nemegrod/sirdar-force-graph/security). Say which version it concerns, what can happen, and how to make it happen.

## What the package promises

- Labels, texts and other data are put into the page as text, never as markup or script. An element that the application's own tooltip function returns is put in as it is.
- A colour for which a browser could load something counts as omitted.
- The text of an SVG given to `svgShape` is read for forms, their lines and colours only. No element, attribute or text of it gets into the page, and nothing in it is run or loaded. The picture is drawn with elements of the package's own, from the numbers and colours that were read.
- It makes no request of its own, stores nothing and sends nothing.
- The `src` of an `image` that the application gives a node is taken when it is an address of `http:` or `https:`, one relative to the page, or `data:` of an image type, judged as the browser reads it, and not the page itself. No other address reaches the browser, and none is written to the console. The browser fetches the image, for nodes that are shown, in 2D or while 3D is in view, with the cookies it has for that server, and it is used as a picture only: a script in an SVG behind the address does not run, and nothing it refers to is loaded. Whom the addresses lead to, and what those servers learn, is the application's to answer for.
- It works under a content security policy that allows only scripts and styles from the page's own origin, and the images that the application gives nodes.

A breach of one of these is a vulnerability.
