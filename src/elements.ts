/** What one OSL element says about itself: its kind in words, its wording, its options and what it reads. */
import {
  Expressions,
  extractContentDirectiveConditions,
  extractContentTemplateSlots,
  RESOURCE_KINDS,
  visitDynamicFields,
  type Program,
  type Resource,
} from '@questra-ai/osl/core';
import type { FlowCondition, FlowElement, FlowOption, FlowRead, FlowReadUse, FlowSettings } from './contracts.js';
import type { ChoicesOf } from './choices.js';
import { digest } from './digest.js';
import { elementsOf } from './program.js';
import { plain, shorten, wordsFor } from './words.js';

const TYPES: Record<string, string> = {
  text: 'Open text',
  number: 'Number',
  date: 'Date',
  time: 'Time',
  textList: 'Text list',
  numberList: 'Number list',
  radio: 'Single choice',
  checkbox: 'Multiple choice',
  rank: 'Ranking',
  radioGrid: 'Single choice grid',
  checkboxGrid: 'Multiple choice grid',
  numberGrid: 'Number grid',
  textGrid: 'Text grid',
  maxdiff: 'MaxDiff',
  conjoint: 'Conjoint',
  recording: 'Recording',
  textHighlight: 'Text highlight',
  aiFollowUp: 'AI follow-up',
  custom: 'Custom',
  display: 'Message',
};
export const typeOf = (kind: string): string => TYPES[kind] ?? kind;

/** What each field of an element is for, by the first part of its path. */
const USES: Record<string, FlowReadUse> = {
  when: 'condition',
  choices: 'options',
  rows: 'options',
  columns: 'options',
  items: 'options',
  profiles: 'options',
  set: 'options',
  from: 'options',
  over: 'options',
  prompt: 'wording',
  instructions: 'wording',
  content: 'wording',
  message: 'wording',
  messages: 'wording',
  question: 'wording',
  objective: 'wording',
  validation: 'rules',
  confirmation: 'rules',
  expression: 'calculation',
  cells: 'condition',
  autoSet: 'autoAnswer',
  balanceOn: 'balance',
};

const ORDERS: Record<string, string> = {
  shuffle: 'random',
  rotate: 'random starting point',
  flip: 'as written or reversed',
  alphabetical: 'alphabetical',
};
/** The order a list is shown in: its own setting, a `shuffle(…)` around it, and any order inside its groups. */
function orderOf(order: unknown, source: unknown): string | undefined {
  const { expression, choices } = (source ?? {}) as { expression?: string; choices?: { order?: string }[] };
  const whole = typeof order === 'string' ? order : /^\s*shuffle\(/.test(expression ?? '') ? 'shuffle' : undefined;
  const inGroups = [
    ...new Set((choices ?? []).flatMap((entry) => (entry.order ? [ORDERS[entry.order] ?? entry.order] : []))),
  ];
  const parts = [...(whole ? [ORDERS[whole] ?? whole] : []), ...inGroups.map((each) => `${each} within groups`)];
  return parts.join(', ') || undefined;
}

const elementSchemas = new Set(RESOURCE_KINDS.map((kind) => kind.schema));
const TITLE_LENGTH = 400;
/** A design written into a condition or a list can run to megabytes; nobody reads that in a side panel. */
const EXPRESSION_LENGTH = 1_500;
const CONDITION_LENGTH = 500;

/** Fields the graph itself stands for, and notes for whoever reads the code. */
const NOT_SETTINGS = new Set(['kind', 'name', 'when', 'body', 'to', 'outcome', 'message', 'annotations']);
export function settingsOf(resource: Resource): { settings?: FlowSettings } {
  const settings = Object.entries(resource).filter(([field, value]) => value !== undefined && !NOT_SETTINGS.has(field));
  return settings.length
    ? { settings: Object.fromEntries(settings.map(([field, value]) => [field, digest(value)])) }
    : {};
}
/** One fingerprint for a declaration no step stands for. */
export const digestOf = (resource: Resource): string => digest({ ...resource, annotations: undefined });

export type Reader = {
  condition(expression: string | undefined): FlowCondition | undefined;
  /** The elements a resource reads in its own fields; those in its body read for themselves. */
  reads(resource: Resource): FlowRead[];
  element(resource: Resource, condition?: FlowCondition): FlowElement;
  /** What least fill balances on: `S2.value` is the answer to S2, and anything else is a yes or no. */
  category(expression: string): string;
  /** The options that end the survey, by outcome name; null is the built-in screen-out. */
  exits(resource: Resource): Map<string | null, string[]>;
};

/** An expression as written, cut where it is too long to read. */
export const written = (expression: string): string => shorten(expression, EXPRESSION_LENGTH);

export function readerFor(program: Program, choicesOf: ChoicesOf): Reader {
  const words = wordsFor(program, choicesOf);
  const elements = elementsOf(program);

  const condition: Reader['condition'] = (expression) =>
    expression === undefined || expression.trim() === 'true'
      ? undefined
      : {
          text: shorten(words(expression), CONDITION_LENGTH),
          expression: written(expression),
          ...(expression.length > EXPRESSION_LENGTH ? { digest: digest(expression) } : {}),
        };

  const reads: Reader['reads'] = (resource) => {
    const schema = RESOURCE_KINDS.find((kind) => kind.kind === resource.kind)?.schema;
    if (!schema) return [];
    const found = new Map<string, Set<FlowReadUse>>();
    visitDynamicFields(
      schema,
      resource,
      ({ contract, path }, value) => {
        if (typeof value !== 'string') return;
        const expressions =
          contract.kind === 'expression'
            ? [value]
            : contract.kind === 'content' || contract.kind === 'highlight'
              ? [...extractContentTemplateSlots(value), ...extractContentDirectiveConditions(value)]
              : [];
        // `choices[2].label` is wording inside the options; `choices[2].when` decides which are offered.
        const use = contract.kind === 'expression' ? (USES[path.split(/[.[]/)[0]!] ?? 'other') : 'wording';
        for (const name of expressions.flatMap((expression) => [
          ...Expressions.referencedRootIdentifiers(expression),
        ])) {
          if (name === (resource as { name?: string }).name || !elements.has(name)) continue;
          found.set(name, (found.get(name) ?? new Set()).add(use));
        }
      },
      elementSchemas,
    );
    return [...found].map(([name, uses]) => ({ name, kind: elements.get(name)!.kind, uses: [...uses] }));
  };

  const listOf = (source: unknown): FlowOption[] | null =>
    choicesOf(source as never, program)?.map((choice) => {
      const when = condition(choice.when);
      return {
        value: String(choice.value),
        label: plain(choice.label) || String(choice.value),
        ...(when ? { when } : {}),
        ...(choice.terminate ? { ends: true } : {}),
        ...(choice.locked ? { fixed: true } : {}),
      };
    }) ?? null;

  const category: Reader['category'] = (expression) =>
    /^[\w.]+\.value$/.test(expression.trim())
      ? expression.trim().slice(0, -'.value'.length)
      : shorten(words(expression), CONDITION_LENGTH);

  /** An answer given for the respondent: by its label where the option is written out, else as the OSL writes it. */
  const answerOf = (expression: string, options: readonly FlowOption[] | null | undefined): string => {
    const parsed = Expressions.parseExpression(expression);
    const values = !parsed.ok ? [] : parsed.node.t === 'arr' ? parsed.node.items : [parsed.node];
    const labels = values.map((each) =>
      each.t === 'lit' ? options?.find((option) => option.value === String(each.v))?.label : undefined,
    );
    return labels.length && labels.every((label) => label !== undefined) ? labels.join(', ') : written(expression);
  };

  const element: Reader['element'] = (resource, shown) => {
    const fields = resource as Record<string, unknown>;
    const wording = [fields.prompt, fields.content, fields.instructions].find(
      (text): text is string => typeof text === 'string' && plain(text) !== '',
    );
    const picked = fields.choices ?? fields.columns ?? fields.items;
    const options = picked === undefined ? undefined : listOf(picked);
    const rows = fields.rows === undefined ? undefined : listOf(fields.rows);
    const optionOrder = orderOf(fields.order ?? fields.columnOrder, picked);
    const rowOrder = orderOf(fields.rowOrder, fields.rows);
    const auto = fields.autoSet as { when: string; value: string } | undefined;
    const automatic = condition(auto?.when);
    return {
      name: String(fields.name),
      kind: resource.kind,
      type: typeOf(resource.kind),
      title: shorten(wording === undefined ? '' : plain(wording), TITLE_LENGTH),
      ...(shown ? { condition: shown } : {}),
      ...(options ? { options } : {}),
      ...(rows ? { rows } : {}),
      ...(options === null || rows === null ? { dynamicOptions: true } : {}),
      ...(optionOrder ? { optionOrder } : {}),
      ...(rowOrder ? { rowOrder } : {}),
      ...(auto && auto.when.trim() !== 'false'
        ? { autoAnswer: { ...(automatic ? { condition: automatic } : {}), answer: answerOf(auto.value, options) } }
        : {}),
      reads: reads(resource),
      ...settingsOf(resource),
    };
  };

  const exits: Reader['exits'] = (resource) => {
    const fields = resource as Record<string, unknown>;
    const byOutcome = new Map<string | null, string[]>();
    const add = (outcome: string | null, label: string) =>
      byOutcome.set(outcome, [...(byOutcome.get(outcome) ?? []), label]);
    for (const list of [fields.choices, fields.columns]) {
      if (list === undefined) continue;
      const ending = (choicesOf(list as never, program) ?? []).filter((choice) => choice.terminate);
      for (const choice of ending) add(choice.terminateOutcome ?? null, plain(choice.label) || String(choice.value));
      if (!ending.length)
        for (const { outcome, label } of writtenEndings(list))
          add(outcome, label === undefined ? 'Some answers' : plain(label));
    }
    return byOutcome;
  };

  return { condition, reads, element, category, exits };
}

/** The options that say they end the survey inside an expression, for a list that cannot be written out. */
function writtenEndings(source: unknown): { outcome: string | null; label?: string }[] {
  const { expression } = source as { expression?: string };
  if (!expression?.includes('terminate')) return [];
  const parsed = Expressions.parseExpression(expression);
  const found: { outcome: string | null; label?: string }[] = [];
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    const node = value as Expressions.Node;
    if (node.t === 'obj') {
      const fields = new Map(node.entries);
      const [ends, label] = [fields.get('terminate'), fields.get('label')];
      // `terminate = c.terminate` only passes on what another list says.
      if (ends && ends.t !== 'member' && !(ends.t === 'lit' && !ends.v)) {
        const outcome = ends.t === 'obj' ? new Map(ends.entries).get('outcome') : undefined;
        found.push({
          outcome: outcome?.t === 'ident' ? outcome.name : outcome?.t === 'lit' ? String(outcome.v) : null,
          ...(label?.t === 'lit' ? { label: String(label.v) } : {}),
        });
      }
    }
    Object.values(value).forEach(visit);
  };
  if (parsed.ok) visit(parsed.node);
  return found;
}
