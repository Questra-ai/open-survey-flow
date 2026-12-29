import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { Shuffle, WandSparkles } from 'lucide-react';
import { isRemoved, type FlowElementChange, type FlowStepChange } from '../changes.js';
import type { FlowNode } from '../contracts.js';
import type { FlowLinks } from '../view.js';
import { cx } from './controls.js';
import { choosing, LOOKS, lookOf, outlinePath, STATUS_LABEL } from './kinds.js';
import { LISTED, type Box, type FlowLayout, type RoutedEdge } from './layout.js';

type Emphasis = 'plain' | 'selected' | 'uses' | 'usedBy' | 'faded';
type StepNode = Node<
  { step: FlowNode; change: FlowStepChange | undefined; emphasis: Emphasis; onSelect: (id: string) => void },
  'step'
>;
type RegionNode = Node<{ title: string; region: 'loop' | 'random'; faded: boolean }, 'region'>;
type LineEdge = Edge<{ line: RoutedEdge; emphasis: 'plain' | 'strong' | 'faded' }, 'line'>;
type DependencyEdge = Edge<{ path: string; uses: boolean }, 'dependency'>;

/** Room the details take over the right of the graph; `styles.css` draws them this wide. */
const DETAILS_WIDTH = 352;
const OPENING_ZOOM = 0.9;

export function FlowCanvas({
  steps,
  changes,
  layout,
  links,
  selected,
  target,
  onSelect,
}: {
  steps: readonly FlowNode[];
  /** How each step differs from the revision it is compared with. */
  changes: ReadonlyMap<string, FlowStepChange> | undefined;
  layout: FlowLayout;
  links: FlowLinks;
  selected: FlowNode | undefined;
  /** A step to bring into view; a new object each time, so asking twice moves twice. */
  target: { id: string } | null;
  onSelect: (id: string | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const { setCenter, setViewport, getViewport } = useReactFlow();
  const [opened, setOpened] = useState(false);

  const related = useMemo(() => {
    if (!selected) return null;
    const ids = (found: ReturnType<FlowLinks['uses']>) =>
      new Set(found.flatMap(({ node }) => (node && layout.nodes.has(node.id) ? [node.id] : [])));
    return { uses: ids(links.uses(selected)), usedBy: ids(links.usedBy(selected)) };
  }, [selected, links, layout]);

  const reveal = useCallback(
    (id: string) => {
      const box = layout.nodes.get(id);
      const width = container.current?.clientWidth ?? 0;
      if (!box || width === 0) return;
      const zoom = Math.max(getViewport().zoom, OPENING_ZOOM);
      // Where the details would leave no room beside them, they cover the lower half instead.
      const beside = width >= DETAILS_WIDTH * 2;
      void setCenter(
        box.x + box.width / 2 + (beside ? DETAILS_WIDTH / 2 / zoom : 0),
        box.y + box.height / 2 + (beside ? 0 : (container.current?.clientHeight ?? 0) / 4 / zoom),
        { zoom, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350 },
      );
    },
    [layout, getViewport, setCenter],
  );

  const select = useCallback(
    (id: string) => {
      onSelect(id);
      const box = layout.nodes.get(id);
      if (!box || !container.current) return;
      const { x, y, zoom } = getViewport();
      const { clientWidth, clientHeight } = container.current;
      // Leave the view alone unless the details would open over the step.
      const covered =
        clientWidth >= DETAILS_WIDTH * 2
          ? (box.x + box.width) * zoom + x > clientWidth - DETAILS_WIDTH
          : (box.y + box.height) * zoom + y > clientHeight * 0.45;
      if (covered) reveal(id);
    },
    [layout, getViewport, onSelect, reveal],
  );

  // Among changes, everything that stayed as it was steps back. Changes with no step on show leave the graph as it is.
  const comparing = useMemo(() => steps.some((step) => changes?.has(step.id)), [steps, changes]);
  const following = related !== null && related.uses.size + related.usedBy.size > 0;

  const nodes = useMemo(
    (): (StepNode | RegionNode)[] => [
      ...layout.regions.map((region): RegionNode => ({
        id: `region:${region.id}`,
        type: 'region',
        position: { x: region.x, y: region.y },
        width: region.width,
        height: region.height,
        data: {
          title: region.title,
          region: region.kind,
          faded: comparing && !steps.every((step) => !step.regions.includes(region.id) || changes?.has(step.id)),
        },
        zIndex: -1,
        selectable: false,
        focusable: false,
        style: { pointerEvents: 'none' },
      })),
      ...steps.map((step): StepNode => {
        const { x, y, width, height } = layout.nodes.get(step.id)!;
        const change = changes?.get(step.id);
        const emphasis: Emphasis =
          step.id === selected?.id
            ? 'selected'
            : related?.uses.has(step.id)
              ? 'uses'
              : related?.usedBy.has(step.id)
                ? 'usedBy'
                : (comparing || following) && !change
                  ? 'faded'
                  : 'plain';
        return {
          id: step.id,
          type: 'step',
          position: { x, y },
          width,
          height,
          data: { step, change, emphasis, onSelect: select },
        };
      }),
    ],
    [steps, changes, comparing, following, layout, related, selected?.id, select],
  );

  const edges = useMemo((): (LineEdge | DependencyEdge)[] => {
    // A line is new or gone with the step at either end of it; new wording leaves the lines around it as they were.
    const differs = (id: string) => ['added', 'removed', 'moved'].includes(changes?.get(id)?.status ?? '');
    const lines = layout.edges.map((line): LineEdge => {
      const strong = selected !== undefined && (line.source === selected.id || line.target === selected.id);
      return {
        id: line.id,
        source: line.source,
        target: line.target,
        type: 'line',
        data: {
          line,
          emphasis: strong
            ? 'strong'
            : (comparing || following) && !isRemoved(line.id) && !differs(line.source) && !differs(line.target)
              ? 'faded'
              : 'plain',
        },
      };
    });
    if (!selected || !related) return lines;
    const here = layout.nodes.get(selected.id);
    if (!here) return lines;
    const dependency = (from: string, to: string, uses: boolean): DependencyEdge => ({
      id: `dependency:${from}>${to}`,
      source: from,
      target: to,
      type: 'dependency',
      zIndex: 1,
      data: { uses, path: arc(layout.nodes.get(from)!, layout.nodes.get(to)!) },
    });
    return [
      ...lines,
      ...[...related.uses].filter((id) => id !== selected.id).map((id) => dependency(id, selected.id, true)),
      ...[...related.usedBy]
        .filter((id) => id !== selected.id && !related.uses.has(id))
        .map((id) => dependency(selected.id, id, false)),
    ];
  }, [changes, comparing, following, layout, related, selected]);

  // Open on the start of the survey at a size that reads, not on all of it at one that does not.
  useEffect(() => {
    if (opened) return;
    const first = steps[0] && layout.nodes.get(steps[0].id);
    const width = container.current?.clientWidth ?? 0;
    if (!first || width === 0) return;
    void setViewport({
      x: width / 2 - (first.x + first.width / 2) * OPENING_ZOOM,
      y: 32 - first.y * OPENING_ZOOM,
      zoom: OPENING_ZOOM,
    });
    setOpened(true);
  }, [opened, steps, layout, setViewport]);

  useEffect(() => {
    if (target) reveal(target.id);
  }, [target, reveal]);

  return (
    <div ref={container} className="oslf-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onPaneClick={() => onSelect(null)}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panOnScroll
        zoomOnDoubleClick={false}
        minZoom={0.02}
        maxZoom={1.75}
        aria-label="Survey flow graph"
      >
        <Background gap={20} size={1.2} />
        <MiniMap
          pannable
          zoomable
          position="bottom-left"
          ariaLabel="Overview of the survey"
          className="oslf-minimap"
          nodeColor={(node) => {
            if (node.type !== 'step') return 'transparent';
            const { step, emphasis } = (node as StepNode).data;
            return emphasis === 'faded'
              ? 'color-mix(in oklab, var(--oslf-muted) 25%, transparent)'
              : LOOKS[lookOf(step)].map;
          }}
          nodeStrokeWidth={0}
          width={120}
          height={190}
        />
      </ReactFlow>
    </div>
  );
}

/** A curve from one step's right side round to another's, clear of the lines between them. */
function arc(from: Box, to: Box): string {
  const [x1, y1] = [from.x + from.width, from.y + from.height / 2];
  const [x2, y2] = [to.x + to.width, to.y + to.height / 2];
  const out = Math.max(x1, x2) + Math.min(220, 40 + Math.abs(y2 - y1) / 6);
  return `M${x1},${y1}C${out},${y1} ${out},${y2} ${x2 + 3},${y2}`;
}

const Step = memo(function Step({
  data: { step, change, emphasis, onSelect },
  width = 0,
  height = 0,
}: NodeProps<StepNode>) {
  const look = lookOf(step);
  const { icon: Icon, outline, label, dashed } = LOOKS[look];
  const inert = (step.kind === 'start' && !change) || step.kind === 'repeat';
  const gone = change?.status === 'removed';
  // An ending comes and goes with the step that leads to it, which says so.
  const badge =
    change && step.kind !== 'repeat' && !(step.kind === 'end' && (change.status === 'added' || gone))
      ? STATUS_LABEL[change.status]
      : undefined;
  const path = outlinePath(outline, width, height);
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} className="oslf-handle" />
      <button
        type="button"
        disabled={inert}
        onClick={() => onSelect(step.id)}
        aria-pressed={emphasis === 'selected'}
        aria-label={`${badge ? `${badge}. ` : ''}${label}: ${[step.names.join(', '), step.elements?.[0]?.title ?? step.title].filter(Boolean).join('. ')}`}
        style={{ width, height }}
        className={cx('oslf-step', `oslf-look-${look}`, `oslf-step-${emphasis}`)}
      >
        <svg aria-hidden width={width} height={height}>
          {change ? (
            <path
              d={path}
              strokeWidth={9}
              strokeLinejoin="round"
              className={cx('oslf-band', `oslf-is-${change.status}`)}
            />
          ) : null}
          {/* Keeps the background from showing through a faded step. */}
          <path d={path} className="oslf-backing" />
          <path
            d={path}
            strokeDasharray={gone || step.unreachable || dashed ? '5 4' : undefined}
            className="oslf-shape oslf-fades"
          />
        </svg>
        <span className={cx('oslf-step-text oslf-fades', outline !== 'card' && 'oslf-centered')}>
          <StepText step={step} change={change} icon={<Icon aria-hidden className="oslf-ink" />} />
        </span>
        {badge ? <span className={cx('oslf-badge oslf-step-badge', `oslf-is-${change!.status}`)}>{badge}</span> : null}
      </button>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="oslf-handle" />
    </>
  );
});

function StepText({ step, change, icon }: { step: FlowNode; change: FlowStepChange | undefined; icon: ReactNode }) {
  const name = (text: string) => <span className="oslf-name oslf-ink oslf-truncate">{text}</span>;
  if (step.kind === 'screen') {
    const elements = step.elements ?? [];
    const [only] = elements;
    if (elements.length === 1 && only) {
      return (
        <>
          <span className="oslf-step-head">
            {icon}
            {name(only.name)}
            <span className="oslf-step-type">{only.type}</span>
          </span>
          <span className="oslf-step-title oslf-lines-2">{only.title || 'No wording'}</span>
          {step.unreachable ? <span className="oslf-unreachable">Never reached</span> : null}
        </>
      );
    }
    // On a screen that changed only in part, the questions that did not step back too.
    const partly = change !== undefined && change.status !== 'added' && change.elements.size > 0;
    return (
      <>
        <span className="oslf-screen-head oslf-muted">
          {icon}
          {elements.length} on one screen
        </span>
        {elements.slice(0, LISTED).map((element) => (
          <span
            key={element.name}
            className={cx('oslf-screen-row', partly && !change.elements.has(element.name) && 'oslf-back')}
          >
            {name(element.name)}
            <span className="oslf-truncate oslf-grow">{element.title}</span>
            {change && change.status !== 'added' ? <Differs change={change.elements.get(element.name)} /> : null}
            {element.autoAnswer ? (
              <WandSparkles role="img" aria-label="Can be answered automatically" className="oslf-ink" />
            ) : null}
            {element.shuffledIn ? (
              <Shuffle role="img" aria-label="Shown in random order" className="oslf-shuffled" />
            ) : null}
          </span>
        ))}
        {elements.length > LISTED ? (
          <span className="oslf-screen-more oslf-muted">{elements.length - LISTED} more</span>
        ) : null}
      </>
    );
  }
  if (step.kind === 'start' || step.kind === 'repeat' || step.kind === 'end') {
    return (
      <>
        <span className="oslf-step-head oslf-ink oslf-strong">
          {icon}
          {step.title}
        </span>
        {step.message ? <span className="oslf-step-message">{step.message}</span> : null}
      </>
    );
  }
  if (step.kind === 'branch') return <span className="oslf-step-title oslf-lines-3">{step.title}</span>;
  if (step.kind === 'autoAnswer') {
    return (
      <>
        <span className="oslf-step-head">
          {icon}
          {name(`Answers ${step.fills?.name ?? step.names[0]}`)}
        </span>
        <span className="oslf-step-title oslf-lines-2">{step.fills ? step.title : 'Always, so it is never shown'}</span>
      </>
    );
  }
  const how = choosing(step);
  return (
    <>
      <span className="oslf-step-head">
        {icon}
        {name(step.names[0] ?? step.title)}
      </span>
      {how ? (
        <span className="oslf-step-title oslf-truncate">{how}</span>
      ) : step.kind === 'calculation' ? (
        <span className="oslf-step-code oslf-truncate">{step.expression ?? step.title}</span>
      ) : step.title !== step.names[0] ? (
        <span className="oslf-step-title oslf-lines-2">{step.title}</span>
      ) : null}
    </>
  );
}

function Differs({ change }: { change: FlowElementChange | undefined }) {
  if (!change) return null;
  const label = STATUS_LABEL[change.status];
  return <span role="img" aria-label={label} title={label} className={cx('oslf-dot', `oslf-is-${change.status}`)} />;
}

function Region({ data: { title, region, faded }, width, height }: NodeProps<RegionNode>) {
  return (
    <div style={{ width, height }} className={cx('oslf-region', `oslf-region-${region}`, faded && 'oslf-back')}>
      {region === 'random' ? <span className="oslf-truncate oslf-block">{title}</span> : null}
    </div>
  );
}

function Line({ id, data }: EdgeProps<LineEdge>) {
  if (!data) return null;
  const { line, emphasis } = data;
  const gone = isRemoved(line.id);
  const tone = `oslf-line-${gone ? 'next' : line.kind}`;
  return (
    <>
      <defs>
        <marker
          id={`arrow:${id}`}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M1,1L9,5L1,9" className={cx('oslf-line', tone)} strokeWidth="1.8" />
        </marker>
      </defs>
      <path
        d={line.path}
        markerEnd={`url(#arrow:${id})`}
        strokeWidth={emphasis === 'strong' ? 2.5 : 1.4}
        strokeDasharray={gone ? '2 4' : line.kind === 'repeat' ? '5 4' : undefined}
        className={cx('oslf-line', tone, emphasis === 'faded' && 'oslf-line-faded')}
      />
      {line.label && line.labelAt ? (
        <EdgeLabelRenderer>
          <span
            title={line.label}
            style={{
              transform: `translate(-50%, -50%) translate(${line.labelAt.x}px, ${line.labelAt.y}px)`,
              maxWidth: line.labelAt.width,
            }}
            className={cx('oslf-line-label oslf-truncate', emphasis === 'faded' && 'oslf-line-label-faded')}
          >
            {line.label}
          </span>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

function Dependency({ data }: EdgeProps<DependencyEdge>) {
  if (!data) return null;
  return (
    <path
      d={data.path}
      strokeWidth={1.75}
      strokeDasharray="1 5"
      strokeLinecap="round"
      className={cx('oslf-line', data.uses ? 'oslf-line-uses' : 'oslf-line-used-by')}
    />
  );
}

const nodeTypes = { step: Step, region: Region };
const edgeTypes = { line: Line, dependency: Dependency };
