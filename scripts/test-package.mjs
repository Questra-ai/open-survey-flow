// Packs the package, installs it in a new app outside this repository and uses it as the README says: draws a survey in
// Node, checks the app's types against the published ones, and builds the app for a browser.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const app = mkdtempSync(path.join(tmpdir(), 'osl-flow-app-'));
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
const write = (file, text) => writeFileSync(path.join(app, file), text);

try {
  run(root, 'npm', 'run', 'build');
  const [{ filename, files }] = JSON.parse(
    run(root, 'npm', 'pack', '--ignore-scripts', '--json', '--pack-destination', app),
  );
  const stray = files
    .map(({ path: file }) => file)
    .filter(
      (file) => !/^(dist\/|package\.json|README\.md|CHANGELOG\.md|LICENSE|NOTICE|THIRD_PARTY_NOTICES\.md)/.test(file),
    );
  if (stray.length) throw new Error(`The package holds files it should not: ${stray.join(', ')}`);

  mkdirSync(path.join(app, 'src'));
  write('package.json', JSON.stringify({ name: 'app', private: true, type: 'module' }));
  const versions = ['react', 'react-dom', 'typescript', '@types/react', '@types/react-dom'].map(
    (name) => `${name}@${manifest.devDependencies[name]}`,
  );
  run(
    app,
    'npm',
    'install',
    '--no-audit',
    '--no-fund',
    `./${filename}`,
    manifest.devDependencies['@questra-ai/osl'],
    ...versions,
    'vite@8',
  );

  write(
    'draw.mjs',
    `
import { parseHcl } from '@questra-ai/osl/core';
import { compareFlows, flowFromOsl } from '@questra-ai/osl-flow';
import { SurveyFlow } from '@questra-ai/osl-flow/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
const draw = async (prompt) => (await flowFromOsl(\`text "Q1" {\\n  prompt = "\${prompt}"\\n}\\n\`, parseHcl)).graph;
const [before, after] = [await draw('Why?'), await draw('Why not?')];
const html = renderToString(createElement(SurveyFlow, { graph: after, earlier: before }));
console.log(JSON.stringify({ steps: after.nodes.length, changes: compareFlows(before, after).items.length, says: /1 change/.test(html) }));
`,
  );
  const drawn = run(app, 'node', 'draw.mjs').trim();
  if (drawn !== '{"steps":3,"changes":1,"says":true}')
    throw new Error(`The installed package drew something else: ${drawn}`);

  write('index.html', '<div id="root" style="height: 100vh"></div><script type="module" src="/src/main.tsx"></script>');
  write(
    'vite.config.js',
    "export default { resolve: { alias: { '@cdktf/hcl2json': '@questra-ai/osl-flow/browser-parser-stub' } } };",
  );
  write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: 'esnext',
        moduleResolution: 'bundler',
        target: 'es2022',
        jsx: 'react-jsx',
        lib: ['es2022', 'dom', 'dom.iterable'],
        types: ['vite/client'],
      },
      include: ['src'],
    }),
  );
  write(
    'src/main.tsx',
    `
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserParser } from '@questra-ai/osl/browser-parser';
import wasm from '@questra-ai/osl/browser-parser/parser.wasm.gz?url';
import { OslSurveyFlow } from '@questra-ai/osl-flow/react/osl';
import '@questra-ai/osl-flow/styles.css';
function App() {
  const [parser, setParser] = useState<Awaited<ReturnType<typeof createBrowserParser>>>();
  useEffect(() => { void createBrowserParser(wasm).then((loaded) => setParser(() => loaded)); }, []);
  return <OslSurveyFlow source={'text "Q1" { prompt = "Why?" }'} parser={parser} />;
}
createRoot(document.getElementById('root')!).render(<App />);
`,
  );
  run(app, 'npx', 'tsc', '-p', '.');
  run(app, 'npx', 'vite', 'build', '--logLevel', 'error');
  console.log(`${filename} installs, draws, type-checks and bundles in a new app.`);
} finally {
  rmSync(app, { recursive: true, force: true });
}
