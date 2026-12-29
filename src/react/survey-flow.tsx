import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { compareFlows, drawChanges } from '../changes.js';
import type { FlowGraph, FlowNode } from '../contracts.js';
import { linksOf, withoutCalculations } from '../view.js';
import { FlowCanvas } from './canvas.js';
import { ChangeList, cx, JumpTo, Notes, Toggle, ViewControls } from './controls.js';
import { FlowDetails } from './details.js';
import { layoutFlow } from './layout.js';

export type SurveyFlowProps = {
  /** The survey to draw, from `surveyFlow` or `flowFromOsl`. */
  graph: FlowGraph;
  /** An earlier version of it. What differs is marked and everything else steps back. */
  earlier?: FlowGraph | undefined;
  /** What to call the earlier version, after the word "since". */
  earlierLabel?: string;
  /** Anything the graph could not show exactly, for the reader to know. */
  notes?: readonly string[];
  /** Your own controls, beside the search. */
  toolbar?: ReactNode;
  /** Follows the page's `color-scheme`, `.dark` or `data-theme` unless set. `system` follows the device. */
  theme?: 'light' | 'dark' | 'system';
  /** The step the reader opened, or null when they closed it. */
  onSelect?: (step: FlowNode | null) => void;
  className?: string;
  style?: CSSProperties;
};

/** An OSL survey as a graph to explore. It fills its parent, which needs a height. */
export function SurveyFlow({ className, style, theme, ...props }: SurveyFlowProps) {
  return (
    <div className={cx('oslf', className)} style={style} data-oslf-theme={theme}>
      <ReactFlowProvider>
        <Viewer {...props} />
      </ReactFlowProvider>
    </div>
  );
}

function Viewer({
  graph,
  earlier,
  earlierLabel = 'the earlier version',
  notes = [],
  toolbar,
  onSelect,
}: Omit<SurveyFlowProps, 'className' | 'style' | 'theme'>) {
  const [calculations, setCalculations] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string } | null>(null);
  const changes = useMemo(() => (earlier ? compareFlows(earlier, graph) : undefined), [earlier, graph]);
  const whole = useMemo(
    () => (earlier && changes ? drawChanges(earlier, graph, changes) : graph),
    [earlier, graph, changes],
  );
  const shown = useMemo(() => {
    if (calculations) return whole;
    const now = withoutCalculations(graph);
    return earlier && changes ? drawChanges(withoutCalculations(earlier), now, changes) : now;
  }, [whole, graph, earlier, changes, calculations]);
  const layout = useMemo(() => layoutFlow(shown), [shown]);
  const links = useMemo(() => linksOf(graph), [graph]);
  const selected = whole.nodes.find((node) => node.id === selectedId);
  const calculated = whole.nodes.filter((node) => node.kind === 'calculation').length;

  const latest = useRef({ whole, onSelect });
  useEffect(() => {
    latest.current = { whole, onSelect };
  });
  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    latest.current.onSelect?.(latest.current.whole.nodes.find((node) => node.id === id) ?? null);
  }, []);
  const open = useCallback(
    (id: string) => {
      // Following a link to a value the graph leaves out brings those values in.
      if (whole.nodes.some((node) => node.id === id && node.kind === 'calculation')) setCalculations(true);
      select(id);
      setTarget({ id });
    },
    [whole, select],
  );

  return (
    <>
      <div className="oslf-toolbar">
        <JumpTo graph={graph} onOpen={open} />
        {toolbar ? <div className="oslf-host">{toolbar}</div> : null}
        {changes ? (
          <ChangeList items={changes.items} since={earlierLabel} selectedId={selectedId} onOpen={open} />
        ) : null}
        {calculated > 0 ? (
          <Toggle
            checked={calculations}
            onChange={(on) => {
              setCalculations(on);
              if (!on && selected?.kind === 'calculation') select(null);
            }}
          >
            Calculated values ({calculated})
          </Toggle>
        ) : null}
        {notes.length > 0 ? <Notes notes={notes} /> : null}
        <ViewControls />
      </div>
      <div className="oslf-body">
        <FlowCanvas
          steps={shown.nodes}
          changes={changes?.steps}
          layout={layout}
          links={links}
          selected={selected}
          target={target}
          onSelect={select}
        />
        {selected ? (
          <aside
            aria-label="Details"
            className="oslf-details"
            onKeyDown={(event) => {
              if (event.key === 'Escape') select(null);
            }}
          >
            <FlowDetails
              key={selected.id}
              step={selected}
              change={changes?.steps.get(selected.id)}
              since={earlierLabel}
              links={links}
              onOpen={open}
              onClose={() => select(null)}
            />
          </aside>
        ) : null}
      </div>
    </>
  );
}
