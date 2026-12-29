import { compileOsl } from './compile.js';
import { describe, expect, it } from 'vitest';
import { compareFlows, drawChanges, isRemoved } from '../src/changes.js';
import { surveyFlow, type FlowGraph } from '../src/index.js';

async function flowOf(source: string): Promise<FlowGraph> {
  const { program, errors } = await compileOsl(source);
  expect(errors).toEqual([]);
  return surveyFlow(program!);
}
async function changesOf(before: string, after: string) {
  const [old, now] = [await flowOf(before), await flowOf(after)];
  const changes = compareFlows(old, now);
  return {
    changes,
    drawn: drawChanges(old, now, changes),
    listed: changes.items.map(({ name, status, differences }) => [
      name,
      status,
      ...differences.map(({ what, before, after }) =>
        before === undefined && after === undefined ? what : `${what}: ${before ?? ''} > ${after ?? ''}`,
      ),
    ]),
  };
}
const radio = (name: string, more = '', choices = '{ value = 1, label = "Yes" }, { value = 2, label = "No" }') =>
  `radio "${name}" {\n  prompt = "Ask ${name}?"\n  choices = [${choices}]\n  ${more}\n}\n`;
const screenOut = (name: string, when: string) => `terminate "${name}" { when = ${when} }\n`;

describe('compareFlows', () => {
  it('finds nothing between two copies of a survey', async () => {
    const source = `${radio('Q1')}${screenOut('t', 'Q1.value == 2')}page "P" {\n${radio('Q2')}${radio('Q3', 'when = Q1.value == 1')}}\n${radio('Q4', 'when = Q1.value == 1')}`;
    const { changes, drawn } = await changesOf(source, source);
    expect(changes.items).toEqual([]);
    expect(changes.steps.size).toBe(0);
    expect(drawn.nodes.some(({ id }) => isRemoved(id))).toBe(false);
  });

  it('does not take a renumbered screen-out or screen for a changed one', async () => {
    const page = (name: string, ...questions: string[]) =>
      `page "${name}" {\n${questions.map((each) => radio(each)).join('')}}\n`;
    const { listed } = await changesOf(
      `${radio('Q1')}${screenOut('stop', 'Q1.value == 2')}${page('page', 'Q2', 'Q3')}${screenOut('stop_2', 'Q2.value == 2')}`,
      `${radio('Q1')}${screenOut('stop', 'Q1.value == 2')}${page('page', 'N1', 'N2')}${screenOut('stop_2', 'N1.value == 1')}${page('page_2', 'Q2', 'Q3')}${screenOut('stop_3', 'Q2.value == 2')}`,
    );
    expect(listed).toEqual([
      ['N1', 'added'],
      ['N2', 'added'],
      ['stop_2', 'added'],
    ]);
  });

  it('says what changed about a question, and that the rest of a change is out of sight', async () => {
    const { listed } = await changesOf(
      `${radio('Q1')}${radio('Q2', 'order = "shuffle"')}number "Q3" {\n  prompt = "Age?"\n  max = 90\n}\n`,
      `${radio('Q1', '', '{ value = 1, label = "Yes" }, { value = 2, label = "Not sure" }, { value = 3, label = "No", terminate = true }')}${radio('Q2').replace('Ask Q2?', 'Ask again?')}number "Q3" {\n  prompt = "Age?"\n  max = 99\n}\n`,
    );
    expect(listed).toEqual([
      [
        'Q1',
        'changed',
        'Option added:  > 2 Not sure',
        'Option “No”: code: 2 > 3',
        'Option “No”: ends the survey: No > Yes',
      ],
      ['Q2', 'changed', 'Wording: Ask Q2? > Ask again?', 'Order of the options: random > as written'],
      ['Q3', 'changed', 'Answer limits'],
    ]);
  });

  it('keeps a removed step where it was and leads round it', async () => {
    const { listed, drawn } = await changesOf(
      `${radio('Q1')}${radio('Q2')}${screenOut('t', 'Q2.value == 2')}${radio('Q3')}`,
      `${radio('Q1')}${radio('Q3')}`,
    );
    expect(listed).toEqual([
      ['Q2', 'removed'],
      ['t', 'removed'],
    ]);
    expect(drawn.nodes.map(({ id }) => id)).toEqual([
      'start:',
      'Q1',
      'was:Q2',
      'was:t',
      'was:t:end',
      'Q3',
      'complete:',
    ]);
    expect(drawn.edges.filter(({ id }) => isRemoved(id)).map(({ source, target }) => `${source}>${target}`)).toEqual([
      'Q1>was:Q2',
      'was:Q2>was:t',
      'was:t>was:t:end',
      'was:t>Q3',
    ]);
    expect(drawn.edges).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'Q1', target: 'Q3' })]));
  });

  it('calls the fewest questions moved, wherever a screen puts them', async () => {
    expect(
      (
        await changesOf(
          `${radio('Q1')}${radio('Q2')}${radio('Q3')}${radio('Q4')}`,
          `${radio('Q1')}${radio('Q3')}${radio('Q4')}${radio('Q2')}`,
        )
      ).listed,
    ).toEqual([['Q2', 'moved', 'Place in the survey: After Q1 > After Q4']]);
    expect(
      (
        await changesOf(
          `page "P" {\n${radio('Q1')}${radio('Q2')}${radio('Q3')}}\n`,
          `page "P" {\n${radio('Q1')}${radio('Q2')}}\n${radio('Q3')}`,
        )
      ).listed,
    ).toEqual([['Q3', 'changed', 'Screen: With Q1, Q2 > On its own']]);
  });

  it('notices a question that comes under a condition already there, and not a condition that is only split in two', async () => {
    const shown = 'when = Q1.value == 1';
    expect(
      (
        await changesOf(
          `${radio('Q1')}${radio('Q2', shown)}${radio('Q3')}`,
          `${radio('Q1')}${radio('Q2', shown)}${radio('Q3', shown)}`,
        )
      ).listed,
    ).toEqual([['Q3', 'changed', 'Shown when: Always > Q1 is “Yes”']]);
    expect(
      (
        await changesOf(
          `${radio('Q1')}${radio('Q2', shown)}${radio('Q3', shown)}`,
          `${radio('Q1')}${radio('Q2', shown)}${radio('N')}${radio('Q3', shown)}`,
        )
      ).listed,
    ).toEqual([['N', 'added']]);
    expect((await changesOf(`${radio('Q1')}${radio('Q2')}`, `${radio('Q1')}${radio('Q2', shown)}`)).listed).toEqual([
      ['', 'added'],
    ]);
    expect(
      (await changesOf(`${radio('Q1')}${radio('Q2', shown)}`, `${radio('Q1')}${radio('Q2', 'when = Q1.value == 2')}`))
        .listed,
    ).toEqual([['', 'changed', 'Condition: Q1 is “Yes” > Q1 is “No”']]);
  });

  it('reports a new destination, a block made random and an answer list no step shows', async () => {
    const skip = (to: string) => `skip "over" {\n  when = Q1.value == 2\n  to = ${to}\n}\n`;
    const block = (random: boolean) => `group "g" {\n  randomize = ${random}\n${radio('Q2')}${radio('Q3')}}\n`;
    const list = (label: string) => `choiceList "pool" { choices = [{ value = 1, label = "${label}" }] }\n`;
    expect(
      (
        await changesOf(
          `${list('A')}${radio('Q1')}${skip('Q4')}${block(false)}${radio('Q4')}${radio('Q5')}`,
          `${list('B')}${radio('Q1')}${skip('Q5')}${block(true)}${radio('Q4')}${radio('Q5')}`,
        )
      ).listed,
    ).toEqual([
      ['', 'changed', 'Answer list pool'],
      ['over', 'changed', 'Skips to: Q4 > Q5'],
      ['Q2', 'changed', 'Order of this block: As written > Random'],
    ]);
  });

  it('tells a renamed question from one replaced, and reports what quotas and calculated values became', async () => {
    const rest = (limit: number, code: number) =>
      `quota "q" {\n  outcome = overQuota\n  cell "a" {\n    when = Q9.value == 1\n    limit = ${limit}\n  }\n}\nvar "v" { expression = Q9.value == 1 ? ${code} : 0 }\n`;
    expect(
      (
        await changesOf(
          `${radio('Q1')}${radio('Q9')}${rest(100, 1)}`,
          `${radio('Q1').replace('"Q1"', '"Q1a"')}${radio('Q9')}${rest(200, 2)}`,
        )
      ).listed,
    ).toEqual([
      ['Q1a', 'changed', 'Name: Q1 > Q1a'],
      ['q', 'changed', 'Cell a: limit: 100 > 200'],
      ['v', 'changed', 'Worked out from: Q9.value == 1 ? 1 : 0 > Q9.value == 1 ? 2 : 0'],
    ]);
  });
});
