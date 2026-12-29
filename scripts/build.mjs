// Builds the package into dist/: the compiled modules with their types, and one stylesheet with React Flow's base
// styles in front of our own, so that a consumer imports a single file.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

rmSync(path.join(root, 'dist'), { recursive: true, force: true });
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', path.join(root, 'tsconfig.build.json')], {
  cwd: root,
  stdio: 'inherit',
});

const base = reactFlowStyles();
const own = readFileSync(path.join(root, 'src/styles.css'), 'utf8');
writeFileSync(
  path.join(root, 'dist/styles.css'),
  `/* React Flow (@xyflow/react), MIT license, Copyright (c) webkid GmbH */\n${base}\n${own}`,
);

// React Flow's base styles, less two things that go wrong in a page's production build:
// - its cascade layer. A reset in a later layer, as Tailwind's can be, overrides it and takes the margin off the map.
//   Ours follow and are more specific, so they win without it.
// - its `color-scheme`. The viewer's own is meant to apply inside the graph, but where a bundler replaces `light-dark()`
//   with properties, React Flow's still sets them, and the steps follow the device instead of the page.
function reactFlowStyles() {
  let css = readFileSync(require.resolve('@xyflow/react/dist/base.css'), 'utf8');
  const layer = '@layer xyflow {';
  for (let start = css.indexOf(layer); start >= 0; start = css.indexOf(layer)) {
    let end = start + layer.length;
    for (let depth = 1; depth; end++) depth += { '{': 1, '}': -1 }[css[end]] ?? 0;
    css = css.slice(0, start) + css.slice(start + layer.length, end - 1) + css.slice(end);
  }
  css = css.replace(/^\s*color-scheme:[^;]*;\n/gm, '');
  if (/@layer|color-scheme/.test(css)) throw new Error("React Flow's base styles changed: see reactFlowStyles");
  return css;
}
