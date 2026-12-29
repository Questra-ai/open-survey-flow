# Working in OSL Flow

- `src/` is the published package. `src/contracts.ts`, `src/changes.ts`, `src/view.ts` and `src/react/index.ts` must not import `@questra-ai/osl`: a page that only shows a graph installs without it. Nothing in `src/` may import Node modules.
- `src/graph.ts` follows the OSL specification. The graph must never say something the survey does not do. What cannot be worked out is marked, not guessed.
- The viewer has no component library. Its class names start with `oslf-` and its colors are in `src/styles.css`, in light and dark.
- `playground/` runs the package from source. `npm run test:package` is what proves the published package works.
- Use made-up surveys only. No customer material, secrets, prompts or unrelated product code, and no survey vendors or their formats by name.
- Run `npm run check`, `npm run lint`, `npm test`, `npm run test:package` and `npm run playground:build` before a pull request.
- Never publish to npm, create a release or push a `v*` tag without explicit authorization. See [releasing](docs/releasing.md).
