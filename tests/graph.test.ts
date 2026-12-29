import { compileOsl } from './compile.js';
import { describe, expect, it } from 'vitest';
import { FlowGraphSchema, surveyFlow, type FlowGraph } from '../src/index.js';

async function flowOf(source: string): Promise<FlowGraph> {
  const { program, errors } = await compileOsl(source);
  expect(errors).toEqual([]);
  return FlowGraphSchema.parse(surveyFlow(program!));
}
/** Every way on from a node, as `label:target`. */
const from = (flow: FlowGraph, id: string) =>
  flow.edges
    .filter((edge) => edge.source === id)
    .map((edge) => `${edge.label ?? edge.kind}:${edge.target}`)
    .sort();
const node = (flow: FlowGraph, id: string) => flow.nodes.find((each) => each.id === id)!;

const yesNo = 'choices = [{ value = 1, label = "Yes" }, { value = 2, label = "No" }]';
const radio = (name: string, more = '') => `radio "${name}" {\n  prompt = "Ask ${name}?"\n  ${yesNo}\n  ${more}\n}\n`;

describe('surveyFlow', () => {
  it('sends the respondents a condition leaves out past what it hides, and shares one branch between elements in a row', async () => {
    const flow = await flowOf(
      `${radio('Q1')}${radio('Q2', 'when = Q1.value == 1')}${radio('Q3', 'when = Q1.value == 1')}${radio('Q4')}`,
    );
    expect(from(flow, 'start:')).toEqual(['next:Q1']);
    expect(node(flow, 'Q2:when')).toMatchObject({
      kind: 'branch',
      title: 'Q1 is “Yes”',
      reads: [{ name: 'Q1', uses: ['condition'] }],
    });
    expect(from(flow, 'Q2:when')).toEqual(['No:Q4', 'Yes:Q2']);
    expect(from(flow, 'Q2')).toEqual(['next:Q3']);
    expect(from(flow, 'Q3')).toEqual(['next:Q4']);
    expect(from(flow, 'Q4')).toEqual(['next:complete:']);
  });

  it('gives a question a skip lands on a branch of its own', async () => {
    const flow = await flowOf(`${radio('Q1')}${radio('Q2')}
skip "over" {
  when = Q2.value == 2
  to   = Q4
}
${radio('Q3', 'when = Q1.value == 1')}${radio('Q4', 'when = Q1.value == 1')}`);
    expect(from(flow, 'over')).toEqual(['No:Q3:when', 'Skip to Q4:Q4:when']);
    expect(from(flow, 'Q3')).toEqual(['next:Q4:when']);
  });

  it('lands a skip on the page that holds its destination and marks what no route reaches', async () => {
    const flow = await flowOf(`${radio('Q1')}
skip "over" {
  when = Q1.value == 2
  to   = Q4
}
skip "always" { to = P }
${radio('Q2')}
page "P" {
${radio('Q3')}${radio('Q4', 'when = Q1.value == 1')}}`);
    expect(from(flow, 'over')).toEqual(['No:P', 'Skip to Q4:P']);
    expect(node(flow, 'Q2').unreachable).toBe(true);
    expect(node(flow, 'P').unreachable).toBeUndefined();
    expect(node(flow, 'P').elements!.map((element) => [element.name, element.condition?.text])).toEqual([
      ['Q3', undefined],
      ['Q4', 'Q1 is “Yes”'],
    ]);
  });

  it('draws every kind of exit with the ending it leads to', async () => {
    const flow = await flowOf(`
outcome "minor" {
  disposition = "screenOut"
  label       = "Under age"
  message     = "**Thank you.**"
}
number "age" { prompt = "Age?" }
terminate "tooYoung" {
  when    = age.value < 18
  outcome = minor
}
radio "job" {
  prompt  = "Job?"
  choices = [{ value = 1, label = "Teacher" }, { value = 2, label = "Marketing", terminate = true }]
}
quota "jobs" {
  outcome = overQuota
  cell "teachers" {
    when  = job.value == 1
    limit = 50
  }
}`);
    expect(node(flow, 'tooYoung').title).toBe('age < 18');
    expect(from(flow, 'tooYoung')).toEqual(['No:job', 'Yes:tooYoung:end']);
    expect(node(flow, 'tooYoung:end')).toMatchObject({
      title: 'Under age',
      disposition: 'screenOut',
      message: 'Thank you.',
    });
    expect(from(flow, 'job')).toEqual(['Marketing:job:end', 'next:jobs']);
    expect(node(flow, 'jobs').cells).toEqual([
      { name: 'teachers', limit: '50', condition: { text: 'job is “Teacher”', expression: 'job.value == 1' } },
    ]);
    expect(from(flow, 'jobs')).toEqual(['Full:jobs:end', 'next:complete:']);
    expect(node(flow, 'jobs:end').disposition).toBe('overQuota');
  });

  it('goes back to the start of a loop and marks what sits in it or in a randomized group', async () => {
    const flow = await flowOf(`
checkbox "brands" {
  prompt = "Which?"
  ${yesNo}
}
forEach "brand" {
  over = brands.selected
  text "why" { prompt = "Why \${brand.item.label}?" }
}
group "mixed" {
  randomize = true
  ${radio('A')}${radio('B')}
}`);
    expect(from(flow, 'brand:next')).toEqual(['After the last item:A', 'Repeat:brand']);
    expect(flow.regions.map((region) => [region.id, region.kind])).toEqual([
      ['brand', 'loop'],
      ['mixed', 'random'],
    ]);
    expect(node(flow, 'why')).toMatchObject({ regions: ['brand'], reads: [{ name: 'brand', uses: ['wording'] }] });
    expect(node(flow, 'brand').reads).toEqual([{ name: 'brands', kind: 'checkbox', uses: ['options'] }]);
    expect(node(flow, 'B').regions).toEqual(['mixed']);
  });

  it('takes a skip through the conditions of the groups it lands inside, except those its respondents already met', async () => {
    const flow = await flowOf(`${radio('Q1')}${radio('Q2')}
skip "outside" {
  when = Q1.value == 2
  to   = Q6
}
group "outer" {
  when = Q2.value == 1
  ${radio('Q3')}
  skip "within" {
    when = Q3.value == 2
    to   = Q6
  }
  ${radio('Q4')}
  group "inner" {
    when = Q3.value == 1
    ${radio('Q5')}${radio('Q6')}
  }
}
${radio('Q7')}`);
    expect(from(flow, 'outside')).toEqual(['No:outer:when', 'Skip to Q6:Q6:landing:0']);
    expect(node(flow, 'Q6:landing:0').title).toBe('Q2 is “Yes”');
    expect(from(flow, 'Q6:landing:0')).toEqual(['No:Q7', 'Yes:Q6:landing:1']);
    expect(from(flow, 'within')).toEqual(['No:Q4', 'Skip to Q6:Q6:landing:1']);
    expect(from(flow, 'Q6:landing:1')).toEqual(['No:Q7', 'Yes:Q6']);
    expect(from(flow, 'Q5')).toEqual(['next:Q6']);
  });

  it('lands a skip to the first question of a group on the condition of the group', async () => {
    const flow = await flowOf(`${radio('Q1')}
skip "over" {
  when = Q1.value == 2
  to   = Q3
}
${radio('Q2')}
group "rest" {
  when = Q2.value == 1
  ${radio('Q3')}${radio('Q4')}
}`);
    expect(from(flow, 'over')).toEqual(['No:Q2', 'Skip to Q3:rest:when']);
    expect(flow.nodes.filter((each) => each.kind === 'branch')).toHaveLength(1);
  });

  it('takes those a question is answered for past it, and marks the question on a screen it shares', async () => {
    const auto = (when: string) => `autoSet = { when = ${when}, value = 2 }`;
    const flow = await flowOf(`${radio('Q1')}${radio('Q2', auto('Q1.value == 1'))}${radio('Q3', auto('true'))}
page "P" {
${radio('Q4', auto('Q1.value == 1'))}${radio('Q5')}}`);
    expect(node(flow, 'Q2:auto')).toMatchObject({
      kind: 'autoAnswer',
      title: 'Q1 is “Yes”',
      fills: { name: 'Q2', answer: 'No' },
      reads: [{ name: 'Q1' }],
    });
    expect(from(flow, 'Q2:auto')).toEqual(['No:Q2', 'Yes:Q3']);
    expect(node(flow, 'Q3')).toMatchObject({
      kind: 'autoAnswer',
      elements: [{ name: 'Q3', autoAnswer: { answer: 'No' } }],
    });
    expect(from(flow, 'Q3')).toEqual(['next:P']);
    expect(node(flow, 'P').elements![0]!.autoAnswer).toMatchObject({
      condition: { text: 'Q1 is “Yes”' },
      answer: 'No',
    });
  });

  it('says how a quota and an assignment choose, and what is shown in an order of its own', async () => {
    const flow = await flowOf(`
radio "Q1" {
  prompt  = "Which?"
  order   = "shuffle"
  choices = [
    { value = 1, label = "Tea" },
    { key = "cold", label = "Cold", order = "alphabetical", choices = [{ value = 2, label = "Juice" }, { value = 3, label = "Cola" }] },
    { value = 9, label = "Other", locked = true }
  ]
}
quota "drinks" {
  method = "leastFill"
  period = "week"
  cell "tea" {
    when  = Q1.value == 1
    limit = 10
  }
}
pick "two" {
  from      = Q1.choices
  count     = 2
  balanceOn = [Q1.value, Q1.value == 1]
}
pick "any" {
  from   = Q1.choices
  method = "random"
}
page "P" {
  ${radio('Q2')}
  group "mixed" {
    randomize = true
    ${radio('Q3')}${radio('Q4')}
  }
}`);
    expect(node(flow, 'Q1').elements![0]).toMatchObject({ optionOrder: 'random, alphabetical within groups' });
    expect(
      node(flow, 'Q1')
        .elements![0]!.options!.filter((option) => option.fixed)
        .map((option) => option.label),
    ).toEqual(['Other']);
    expect(node(flow, 'drinks')).toMatchObject({ leastFill: true, period: 'week' });
    expect(node(flow, 'two')).toMatchObject({
      kind: 'assignment',
      assigns: { method: 'leastFill', count: 2, balanceOn: ['Q1', 'Q1 is “Tea”'] },
    });
    expect(node(flow, 'any').assigns).toEqual({ method: 'random', count: 1, balanceOn: [] });
    expect(node(flow, 'P').elements!.map((element) => element.shuffledIn)).toEqual([undefined, 'mixed', 'mixed']);
  });

  it('draws the endings of a list that cannot be written out, and marks the list', async () => {
    const flow = await flowOf(`
checkbox "Q1" {
  prompt  = "Which?"
  choices = [{ value = 1, label = "A" }, { value = 2, label = "Other", otherSpecify = true }]
}
radio "Q2" {
  prompt  = "Which one?"
  choices = concat([for c in Q1.shown : { value = c.value, label = c.value == 2 ? [for s in Q1.selected : s.otherText if s.value == 2][0] : c.label } if contains(Q1.value, c.value)], [{ value = 9, label = "None", terminate = true }])
}`);
    expect(node(flow, 'Q2').elements![0]).toMatchObject({ dynamicOptions: true });
    expect(from(flow, 'Q2')).toEqual(['None:Q2:end', 'next:complete:']);
  });

  it('takes the options from a host that knows more', async () => {
    const { program } = await compileOsl(radio('Q1'));
    const flow = surveyFlow(program!, { choicesOf: () => [{ value: 7, label: 'Seven' }] });
    expect(node(flow, 'Q1').elements![0]!.options).toEqual([{ value: '7', label: 'Seven' }]);
  });
});
