/** What each kind of step looks like and is called, on the graph and in the details. `styles.css` colors each look. */
import {
  Ban,
  CircleCheck,
  CircleDot,
  Dices,
  Flag,
  FunctionSquare,
  Gauge,
  GitBranch,
  MessageSquareText,
  Play,
  Redo2,
  Repeat,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import type { FlowStatus } from '../changes.js';
import type { FlowNode } from '../contracts.js';

export type Look =
  | 'start'
  | 'question'
  | 'message'
  | 'branch'
  | 'autoAnswer'
  | 'terminate'
  | 'skip'
  | 'quota'
  | 'mark'
  | 'calculation'
  | 'assignment'
  | 'loop'
  | 'complete'
  | 'screenOut'
  | 'overQuota';
export type Outline = 'pill' | 'card' | 'hexagon' | 'octagon' | 'slant';

export const LOOKS: Record<Look, { label: string; icon: LucideIcon; outline: Outline; map: string; dashed?: true }> = {
  start: { label: 'Start', icon: Play, outline: 'pill', map: '#10b981' },
  question: { label: 'Question', icon: CircleDot, outline: 'card', map: '#a78bfa' },
  message: { label: 'Message', icon: MessageSquareText, outline: 'card', map: '#cbd5e1' },
  branch: { label: 'Condition', icon: GitBranch, outline: 'hexagon', map: '#14b8a6' },
  autoAnswer: { label: 'Automatic answer', icon: WandSparkles, outline: 'hexagon', map: '#a78bfa' },
  skip: { label: 'Skip', icon: Redo2, outline: 'slant', map: '#0ea5e9' },
  terminate: { label: 'Screen-out check', icon: Ban, outline: 'octagon', map: '#ef4444' },
  quota: { label: 'Quota', icon: Gauge, outline: 'octagon', map: '#f97316' },
  mark: { label: 'Recorded status', icon: Flag, outline: 'slant', map: '#f59e0b' },
  calculation: { label: 'Calculated value', icon: FunctionSquare, outline: 'card', dashed: true, map: '#94a3b8' },
  assignment: { label: 'Assignment', icon: Dices, outline: 'card', map: '#84cc16' },
  loop: { label: 'Loop', icon: Repeat, outline: 'pill', map: '#6366f1' },
  complete: { label: 'Completed', icon: CircleCheck, outline: 'pill', map: '#059669' },
  screenOut: { label: 'Screened out', icon: Ban, outline: 'pill', map: '#dc2626' },
  overQuota: { label: 'Quota full', icon: Gauge, outline: 'pill', map: '#ea580c' },
};

export const STATUS_LABEL: Record<FlowStatus, string> = {
  added: 'New',
  changed: 'Changed',
  moved: 'Moved',
  removed: 'Removed',
};

export function lookOf(node: FlowNode): Look {
  switch (node.kind) {
    case 'screen':
      return node.elements?.every((element) => element.kind === 'display') ? 'message' : 'question';
    case 'end':
      return node.disposition ?? 'complete';
    case 'repeat':
      return 'loop';
    default:
      return node.kind;
  }
}

/** The outline as an SVG path that fills the given box, a pixel inside it so the stroke is not cut. */
export function outlinePath(outline: Outline, boxWidth: number, boxHeight: number): string {
  const [l, t, r, b] = [1, 1, boxWidth - 1, boxHeight - 1];
  const middle = boxHeight / 2;
  const cut = 14;
  const rounded = (radius: number) =>
    `M${l + radius},${t}H${r - radius}A${radius},${radius} 0 0 1 ${r},${t + radius}V${b - radius}A${radius},${radius} 0 0 1 ${r - radius},${b}H${l + radius}A${radius},${radius} 0 0 1 ${l},${b - radius}V${t + radius}A${radius},${radius} 0 0 1 ${l + radius},${t}Z`;
  switch (outline) {
    case 'pill':
      return rounded((b - t) / 2);
    case 'card':
      return rounded(8);
    case 'hexagon':
      return `M${l},${middle}L${l + cut + 4},${t}H${r - cut - 4}L${r},${middle}L${r - cut - 4},${b}H${l + cut + 4}Z`;
    case 'octagon':
      return `M${l},${t + cut}L${l + cut},${t}H${r - cut}L${r},${t + cut}V${b - cut}L${r - cut},${b}H${l + cut}L${l},${b - cut}Z`;
    case 'slant':
      return `M${l + cut},${t}H${r}L${r - cut},${b}H${l}Z`;
  }
}

export const REASONS = {
  condition: 'condition',
  options: 'answer options',
  wording: 'wording',
  rules: 'answer rules',
  calculation: 'calculation',
  autoAnswer: 'automatic answer',
  balance: 'balancing',
  other: 'settings',
} as const;

/** How a quota or an assignment chooses, in the few words a step has room for. */
export function choosing({ cells, leastFill, period, assigns }: FlowNode): string | undefined {
  if (assigns) {
    const items = `${assigns.count} ${assigns.method === 'random' ? 'random' : 'least-given'} ${assigns.count === 1 ? 'item' : 'items'}`;
    return assigns.balanceOn.length ? `${items}, balanced by ${assigns.balanceOn.join(', ')}` : items;
  }
  if (!cells) return undefined;
  return [
    `${cells.length} ${cells.length === 1 ? 'cell' : 'cells'}`,
    ...(leastFill ? ['least full'] : []),
    ...(period ? [`per ${period}`] : []),
  ].join(' · ');
}
