/** OSL text to a flow graph. */
import type { HclParser, Program } from '@questra-ai/osl/core';
import { createLanguageService } from '@questra-ai/osl/language-service';
import type { FlowGraph } from './contracts.js';
import { surveyFlow, type SurveyFlowOptions } from './graph.js';

export type OslFlow =
  | { graph: FlowGraph; program: Program; error?: undefined }
  /** Why the text is not a survey yet: the first mistake, with its line. */
  | { graph?: undefined; program?: undefined; error: string };

const services = new WeakMap<HclParser, ReturnType<typeof createLanguageService>>();
/** The source of findings about a survey that did compile, such as a condition that can never hold. It can be drawn. */
const VERIFIER = 'osl-verify';

/**
 * Compiles OSL and draws it. `parser` reads the HCL that OSL is written in: `createBrowserParser` from
 * `@questra-ai/osl/browser-parser` in a browser, `parseHcl` from `@questra-ai/osl/core` in Node.
 */
export async function flowFromOsl(source: string, parser: HclParser, options?: SurveyFlowOptions): Promise<OslFlow> {
  const service = services.get(parser) ?? createLanguageService(parser);
  services.set(parser, service);
  try {
    const { program, diagnostics } = await service.diagnostics(source);
    const mistake = diagnostics.find(({ severity, source: from }) => severity === 'error' && from !== VERIFIER);
    if (mistake) return { error: `Line ${mistake.range.start.line + 1}: ${mistake.message}` };
    if (!program) return { error: 'The OSL did not compile.' };
    return { program, graph: surveyFlow(program, options) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
