/** Compiles a test's OSL in Node, and holds it to what an editor would: a test survey with a mistake proves nothing. */
import { parseHcl, type Program } from '@questra-ai/osl/core';
import { createLanguageService } from '@questra-ai/osl/language-service';

const service = createLanguageService(parseHcl);

export async function compileOsl(source: string): Promise<{ program: Program | undefined; errors: string[] }> {
  const { program, diagnostics } = await service.diagnostics(source);
  return {
    program,
    errors: diagnostics
      .filter(({ severity, source: from }) => severity === 'error' && from !== 'osl-verify')
      .map(({ message }) => message),
  };
}
