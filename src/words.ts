/**
 * Conditions in words: `S4.value == 1` reads `S4 is “Yes”`. Answer labels come from the element's own choices. Whatever
 * has no plain wording here is left as the OSL writes it, so a condition is never said to be something it is not.
 */
import { Expressions, type Program } from '@questra-ai/osl/core';
import type { ChoicesOf } from './choices.js';
import { elementsOf } from './program.js';
import { visibleText } from './text.js';

type Node = Expressions.Node;

const COMPARISONS: Record<string, string> = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' };
const STATES = [
  ['answered', 'is answered', 'is not answered'],
  ['presented', 'was shown', 'was not shown'],
  ['full', 'is full', 'is not full'],
] as const;
/** How many values a list of answers names before it says how many more there are. */
const NAMED = 4;
const LABEL_LENGTH = 48;

export const shorten = (text: string, length: number): string =>
  text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;

const SLOT = /(?<!\$)\$\{((?:[^{}]|\{[^{}]*\})*)\}/g;
const DIRECTIVE = /(?<!%)%\{~?\s*(if|else|endif|for|endfor)\b[^{}]*\}/g;

/**
 * Wording in plain text, with the elements it pipes in named (`You chose [Q2]`) and the versions it picks between side by
 * side (`your [Q2] or [Q3]`).
 */
export const plain = (wording: string): string =>
  visibleText(
    wording
      .replace(DIRECTIVE, (_, word: string) => (word === 'else' ? ' or ' : ''))
      .replace(
        SLOT,
        (_, slot: string) => `[${[...new Set(slot.match(/(?<![\w."'])[A-Za-z_]\w*(?=\.)/g))].join(', ') || '…'}]`,
      ),
  );

/** What `<node>.prop` is read of, or null when the node is anything else. */
const ownerOf = (node: Node, ...props: string[]): Node | null =>
  node.t === 'member' && !node.computed && props.includes(node.prop) ? node.obj : null;
const argsOf = (node: Node, name: string): Node[] | null =>
  node.t === 'call' && node.callee.t === 'ident' && node.callee.name === name ? node.args : null;

/** A test of one answer against written values, so tests of the same answer can be said together. */
type AnswerTest = { subject: string; verb: 'is' | 'includes'; values: string[]; not: boolean };

export function wordsFor(program: Program, choicesOf: ChoicesOf): (expression: string) => string {
  const elements = elementsOf(program);

  /** The element whose answer a node reads: `Q1.value`, `Q1.value["row"]`, `Q1.selected`. */
  function answerOf(node: Node): string | null {
    if (node.t === 'ident') return elements.has(node.name) ? node.name : null;
    return node.t === 'member' ? answerOf(node.obj) : null;
  }

  function labelOf(element: string, value: string | number | boolean, lists: readonly string[]): string | null {
    const resource = elements.get(element)?.resource as Record<string, unknown> | undefined;
    for (const list of lists) {
      const found =
        resource?.[list] === undefined
          ? undefined
          : choicesOf(resource[list] as never, program)?.find((choice) => String(choice.value) === String(value));
      if (found) return shorten(plain(found.label), LABEL_LENGTH);
    }
    return null;
  }

  function value(node: Node, subject: Node): string {
    if (node.t !== 'lit') return operand(node);
    if (node.v === null) return 'empty';
    const of = answerOf(subject);
    const label = of === null ? null : labelOf(of, node.v, ['choices', 'columns']);
    return label ? `“${label}”` : typeof node.v === 'string' ? `“${node.v}”` : String(node.v);
  }

  function operand(node: Node): string {
    if (node.t === 'ident') return node.name;
    const owner = ownerOf(node, 'value', 'selected');
    if (owner) return operand(owner);
    if (
      node.t === 'member' &&
      node.computed &&
      node.computedKey?.t === 'lit' &&
      node.computedKey.v !== null &&
      ownerOf(node.obj, 'value')
    ) {
      const of = answerOf(node.obj);
      const row = of === null ? null : labelOf(of, node.computedKey.v, ['rows', 'fields', 'entries']);
      return `${operand(node.obj)} (${row ?? node.computedKey.v})`;
    }
    const counted = argsOf(node, 'length')?.[0];
    if (counted && answerOf(counted) !== null) return `number of answers at ${operand(counted)}`;
    if (node.t === 'lit') return typeof node.v === 'string' ? `“${node.v}”` : String(node.v);
    return Expressions.serialize(node);
  }

  /** A test of an answer against values written in the condition, or null when it is anything else. */
  function answerTest(node: Node): AnswerTest | null {
    if (node.t === 'unary' && node.op === '!') {
      const inner = answerTest(node.arg);
      return inner && { ...inner, not: !inner.not };
    }
    if (node.t === 'bin' && (node.op === '==' || node.op === '!=')) {
      const [subject, against] = node.left.t === 'lit' ? [node.right, node.left] : [node.left, node.right];
      if (against.t !== 'lit' || against.v === null || subject.t === 'lit') return null;
      return { subject: operand(subject), verb: 'is', values: [value(against, subject)], not: node.op === '!=' };
    }
    const [list, item] = argsOf(node, 'contains') ?? [];
    if (list && item) {
      if (list.t === 'arr' && list.items.every((each) => each.t === 'lit')) {
        return { subject: operand(item), verb: 'is', values: list.items.map((each) => value(each, item)), not: false };
      }
      if (item.t === 'lit' && answerOf(list) !== null)
        return { subject: operand(list), verb: 'includes', values: [value(item, list)], not: false };
    }
    return null;
  }

  function say({ subject, verb, values, not }: AnswerTest): string {
    const named = values.slice(0, NAMED);
    const rest = values.length - named.length;
    const list =
      rest > 0
        ? `${named.join(', ')} or ${rest} more`
        : named.length > 1
          ? `${named.slice(0, -1).join(', ')} or ${named.at(-1)}`
          : (named[0] ?? 'nothing');
    if (verb === 'is') return `${subject} ${not ? 'is not' : 'is'} ${list}`;
    return `${subject} ${not ? 'does not include' : 'includes'} ${list}`;
  }

  function all(node: Extract<Node, { t: 'log' }>): string {
    const parts: (AnswerTest | string)[] = [];
    const opened = (each: Node): Node[] =>
      each.t === 'log' && each.op === node.op ? each.children.flatMap(opened) : [each];
    for (const child of opened(node)) {
      const test = answerTest(child);
      // "A or B" of one answer reads as one test, and so does "neither A nor B".
      // One value cannot be two things at once, so "is A and is B" is kept apart.
      const same =
        test &&
        parts.find(
          (part): part is AnswerTest =>
            typeof part !== 'string' &&
            part.subject === test.subject &&
            part.verb === test.verb &&
            part.not === test.not &&
            part.not === (node.op === '&&'),
        );
      if (same) same.values.push(...test.values.filter((each) => !same.values.includes(each)));
      else parts.push(test ?? (child.t === 'log' ? `(${phrase(child)})` : phrase(child)));
    }
    return [...new Set(parts.map((part) => (typeof part === 'string' ? part : say(part))))].join(
      node.op === '&&' ? ' and ' : ' or ',
    );
  }

  function phrase(node: Node): string {
    if (node.t === 'log') return all(node);
    if (node.t === 'lit' && typeof node.v === 'boolean') return node.v ? 'Always' : 'Never';
    const test = answerTest(node);
    if (test) return say(test);
    if (node.t === 'bin') {
      if (node.right.t === 'lit' && node.right.v === null && (node.op === '==' || node.op === '!=')) {
        return `${operand(node.left)} ${node.op === '==' ? 'has no answer' : 'has an answer'}`;
      }
      if (node.op === '==' || node.op === '!=')
        return `${operand(node.left)} ${node.op === '==' ? 'is' : 'is not'} ${operand(node.right)}`;
      if (COMPARISONS[node.op]) return `${operand(node.left)} ${COMPARISONS[node.op]} ${operand(node.right)}`;
    }
    const denied = node.t === 'unary' && node.op === '!' ? node.arg : null;
    for (const [prop, yes, no] of STATES) {
      const owner = ownerOf(denied ?? node, prop);
      if (owner) return `${operand(owner)} ${denied ? no : yes}`;
    }
    if (denied) return `not (${phrase(denied)})`;
    if (node.t === 'ident' || ownerOf(node, 'value')) return `${operand(node)} is true`;
    return Expressions.serialize(node);
  }

  return (expression) => {
    const parsed = Expressions.parseExpression(expression, { preserveComputedKeys: true });
    return parsed.ok ? phrase(parsed.node) : expression;
  };
}
