/** Monaco with OSL's language service, and the parser both it and the graph read OSL with. */
import { createBrowserParser } from '@questra-ai/osl/browser-parser';
import wasm from '@questra-ai/osl/browser-parser/parser.wasm.gz?url';
import { registerOsl } from '@questra-ai/osl/monaco';
import 'monaco-editor/esm/vs/editor/editor.all.js';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

const colors = (dark: boolean) => {
  const [keyword, type, name, text, fn, quiet, number] = dark
    ? ['ff8f98', '5eead4', '9cc9d8', 'c9e29b', 'c4b5fd', '7e949c', 'fdba74']
    : ['c62a3b', '0f766e', '1b5a70', '4d6b12', '6d28d9', '6f8088', 'b45309'];
  return [
    { token: 'keyword', foreground: keyword, fontStyle: 'bold' },
    { token: 'keyword.control', foreground: keyword },
    { token: 'type', foreground: type },
    { token: 'attribute.name', foreground: name },
    { token: 'string', foreground: text },
    { token: 'string.escape', foreground: number },
    { token: 'function', foreground: fn },
    { token: 'constant', foreground: number },
    { token: 'number', foreground: number },
    { token: 'comment', foreground: quiet, fontStyle: 'italic' },
    { token: 'operator', foreground: quiet },
    { token: 'delimiter', foreground: quiet },
  ];
};
monaco.editor.defineTheme('questra-light', {
  base: 'vs',
  inherit: true,
  rules: colors(false),
  colors: {
    'editor.background': '#fdfdfa',
    'editor.foreground': '#17303a',
    'editorLineNumber.foreground': '#a9b6bb',
    'editorLineNumber.activeForeground': '#103743',
    'editor.lineHighlightBackground': '#f3f4ef',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#ff505d',
    'editor.selectionBackground': '#cfe3ea',
  },
});
monaco.editor.defineTheme('questra-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: colors(true),
  colors: {
    'editor.background': '#0c161a',
    'editor.foreground': '#dfe8eb',
    'editorLineNumber.foreground': '#4b626b',
    'editorLineNumber.activeForeground': '#dfe8eb',
    'editor.lineHighlightBackground': '#122027',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#ff505d',
    'editor.selectionBackground': '#24505f',
    'editorWidget.background': '#142127',
    'editorHoverWidget.background': '#142127',
  },
});

export type OslParser = Awaited<ReturnType<typeof createBrowserParser>>;

let ready: Promise<OslParser> | undefined;
/** Loads the parser once and turns on completion, hover, navigation and checks for every OSL model. */
export const loadOsl = (): Promise<OslParser> =>
  (ready ??= createBrowserParser(wasm)
    .then((parser) => {
      registerOsl(monaco, parser);
      return parser;
    })
    .catch((error: unknown) => {
      ready = undefined;
      throw error;
    }));

export { monaco };
