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

const base = readFileSync(require.resolve('@xyflow/react/dist/base.css'), 'utf8');
const own = readFileSync(path.join(root, 'src/styles.css'), 'utf8');
writeFileSync(
  path.join(root, 'dist/styles.css'),
  `/* React Flow (@xyflow/react), MIT license, Copyright (c) webkid GmbH */\n${base}\n${own}`,
);
