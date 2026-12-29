import { parseHcl } from '@questra-ai/osl/core';
import { expect, it } from 'vitest';
import { flowFromOsl } from '../src/index.js';

it('draws OSL, and says where the first mistake is in text that is not a survey', async () => {
  const drawn = await flowFromOsl('text "Q1" {\n  prompt = "Why?"\n}\n', parseHcl);
  expect(drawn.graph?.nodes.map(({ id }) => id)).toEqual(['start:', 'Q1', 'complete:']);
  const { graph, error } = await flowFromOsl('text "Q1" {\n  prompt = "Why?"\n  colour = "red"\n}\n', parseHcl);
  expect(graph).toBeUndefined();
  expect(error).toMatch(/^Line 3: /);
});
