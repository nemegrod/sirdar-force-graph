# Contributing

## Setting up

Node.js 20.19 or later.

```sh
npm ci
npm run dev
```

`npm run dev` serves the example on port 5180, straight from the source.

## Checks

A pull request runs all of these; run them before you open one.

| Command                 | Does                                                                         |
| ----------------------- | ---------------------------------------------------------------------------- |
| `npm run format:check`  | Checks the formatting; `npm run format` corrects it                          |
| `npm run lint`          | Checks style, and which module may import which                              |
| `npm run typecheck`     | Checks the types of source, tests, example and scripts                       |
| `npm test`              | Runs all tests; `npx vitest run <file>` runs one file                        |
| `npm run build`         | Builds the package into `dist/`; `npm run build -- --watch` goes on doing so |
| `npm run check:package` | Checks what would be packed: files, imports, types and weight. Needs a build |
| `npm run example:build` | Builds the example                                                           |

## Where things are

- `src/core`: the graph, without React. `src/react`: the component and its parts. `src/3d`: the 3D drawing, the only place that uses `three`.
- `tests/unit`: tests of functions, in Node.js. `tests/integration`: tests of the graph in a page, in jsdom. `tests/types`: code that only has to compile.
- `examples/sirdarstore`: the example.

## Rules

- A change of behaviour comes with a test.
- A change to the public interface (an exported name, an attribute, a setting, a prop, a command, a text key, a CSS variable, a default or a key) has its line in `CHANGELOG.md` and in the tables of `README.md`, in the same pull request.
- The package stays neutral: no data format and no field of knowledge in `src`. The meaning of nodes and links belongs to the application.
- A text that is displayed or spoken is a key in `src/core/texts.ts`. A colour is a variable in `src/style.css`.
- No new dependency without a reason in the pull request.
- Test data is invented. No personal data and no secrets.

Contributions are under the Apache License 2.0, as the package is.
