/**
 * Stands in for `@cdktf/hcl2json` in a browser bundle. `@questra-ai/osl/core` reaches for that parser when it runs in
 * Node, and bundlers follow the import although a browser never runs it. Point your bundler's alias for
 * `@cdktf/hcl2json` here, and give the viewer the parser from `@questra-ai/osl/browser-parser`.
 */
export function parse(): never {
  throw new Error('Use createBrowserParser from @questra-ai/osl/browser-parser in a browser.');
}
