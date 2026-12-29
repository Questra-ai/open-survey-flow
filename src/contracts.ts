/** The flow graph. Plain JSON, so it can be drawn in one place and shown in another. Needs only zod. */
import { z } from 'zod';

/** What an element reads another one for. */
export const FlowReadUseSchema = z.enum([
  'condition',
  'options',
  'wording',
  'rules',
  'calculation',
  'autoAnswer',
  'balance',
  'other',
]);

/** An element whose answer or value another element reads. */
export const FlowReadSchema = z.object({
  name: z.string(),
  /** The OSL kind of the element read, such as `radio`, `var` or `param`. */
  kind: z.string(),
  uses: z.array(FlowReadUseSchema),
});

export const FlowConditionSchema = z.object({
  /** The condition in words, with answer labels in place of codes. */
  text: z.string(),
  /** The condition as the OSL writes it. */
  expression: z.string(),
  /** A fingerprint of the whole expression, where it is too long to be given in full. */
  digest: z.string().optional(),
});

/**
 * A fingerprint of each setting, by its OSL field. It shows that a setting differs between two revisions, including
 * one the graph does not show or shows only the start of.
 */
export const FlowSettingsSchema = z.record(z.string(), z.string());

export const FlowOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
  when: FlowConditionSchema.optional(),
  /** Picking it ends the survey. */
  ends: z.boolean().optional(),
  /** It keeps its place when the list is reordered. */
  fixed: z.boolean().optional(),
});

/** A question or a message on a screen. */
export const FlowElementSchema = z.object({
  name: z.string(),
  /** The OSL kind. */
  kind: z.string(),
  /** The kind in words, such as "Single choice". */
  type: z.string(),
  /** The wording respondents read, without formatting. */
  title: z.string(),
  condition: FlowConditionSchema.optional(),
  options: z.array(FlowOptionSchema).optional(),
  rows: z.array(FlowOptionSchema).optional(),
  /** Set when the list depends on earlier answers and cannot be written out. */
  dynamicOptions: z.boolean().optional(),
  /** How each respondent's order of the options or the rows is drawn, in words. Absent when it is the written one. */
  optionOrder: z.string().optional(),
  rowOrder: z.string().optional(),
  /** Set when the survey can answer it instead of showing it. No condition: it always does. */
  autoAnswer: z.object({ condition: FlowConditionSchema.optional(), answer: z.string() }).optional(),
  /** The randomized group it is in, on a screen that shuffles some of what it shows. */
  shuffledIn: z.string().optional(),
  reads: z.array(FlowReadSchema),
  settings: FlowSettingsSchema.optional(),
});

export const FlowNodeKindSchema = z.enum([
  'start',
  'screen',
  'branch',
  'autoAnswer',
  'terminate',
  'skip',
  'quota',
  'mark',
  'calculation',
  'assignment',
  'loop',
  'repeat',
  'end',
]);

export const FlowDispositionSchema = z.enum(['complete', 'screenOut', 'overQuota']);

export const FlowNodeSchema = z.object({
  id: z.string(),
  kind: FlowNodeKindSchema,
  title: z.string(),
  /** The element names that lead to this node: the element itself, or everything on the screen. */
  names: z.array(z.string()),
  condition: FlowConditionSchema.optional(),
  /** What respondents see, on a screen; or the question itself, where it is always answered automatically. */
  elements: z.array(FlowElementSchema).optional(),
  /** Each quota cell with its limit. */
  cells: z.array(z.object({ name: z.string(), limit: z.string(), condition: FlowConditionSchema })).optional(),
  /** A quota that gives each respondent one matching cell, the least full, instead of counting every match. */
  leastFill: z.boolean().optional(),
  /** The calendar period a quota's counts start over in. */
  period: z.enum(['day', 'week', 'month', 'quarter', 'year']).optional(),
  /** How an assignment is drawn. */
  assigns: z
    .object({
      method: z.enum(['leastFill', 'random']),
      count: z.number().int(),
      /** The categories least fill is kept even within, in words. */
      balanceOn: z.array(z.string()),
    })
    .optional(),
  /** The question an automatic answer is for, and the answer. */
  fills: z.object({ name: z.string(), answer: z.string() }).optional(),
  /** How the ending counts, on an ending or a recorded status. */
  disposition: FlowDispositionSchema.optional(),
  /** The closing message, on an ending. */
  message: z.string().optional(),
  /** What a calculated value is worked out from, as the OSL writes it. */
  expression: z.string().optional(),
  /** The loops and randomized blocks it sits in, outermost first. */
  regions: z.array(z.string()),
  /** The branches it is behind the Yes side of, outermost first. */
  within: z.array(z.string()),
  reads: z.array(FlowReadSchema),
  /** On the start, the survey's own settings and the declarations no step stands for, as `kind:name`. */
  settings: FlowSettingsSchema.optional(),
  /** No route through the survey leads here. */
  unreachable: z.boolean().optional(),
});

export const FlowEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  /** `yes` and `no` are the two sides of a condition; `repeat` goes back to the start of a loop. */
  kind: z.enum(['next', 'yes', 'no', 'exit', 'repeat']),
  label: z.string().optional(),
});

export const FlowRegionSchema = z.object({
  id: z.string(),
  kind: z.enum(['loop', 'random']),
  title: z.string(),
});

export const FlowGraphSchema = z.object({
  nodes: z.array(FlowNodeSchema),
  edges: z.array(FlowEdgeSchema),
  regions: z.array(FlowRegionSchema),
});

export type FlowReadUse = z.infer<typeof FlowReadUseSchema>;
export type FlowRead = z.infer<typeof FlowReadSchema>;
export type FlowCondition = z.infer<typeof FlowConditionSchema>;
export type FlowSettings = z.infer<typeof FlowSettingsSchema>;
export type FlowOption = z.infer<typeof FlowOptionSchema>;
export type FlowElement = z.infer<typeof FlowElementSchema>;
export type FlowNodeKind = z.infer<typeof FlowNodeKindSchema>;
export type FlowDisposition = z.infer<typeof FlowDispositionSchema>;
export type FlowNode = z.infer<typeof FlowNodeSchema>;
export type FlowEdge = z.infer<typeof FlowEdgeSchema>;
export type FlowRegion = z.infer<typeof FlowRegionSchema>;
export type FlowGraph = z.infer<typeof FlowGraphSchema>;
