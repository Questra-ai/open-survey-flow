/** The viewer for OSL text, compiled where it is shown. */
import { useEffect, useRef, useState } from 'react';
import type { HclParser } from '@questra-ai/osl/core';
import { flowFromOsl } from '../compile.js';
import type { FlowGraph } from '../contracts.js';
import type { SurveyFlowOptions } from '../graph.js';
import { cx } from './controls.js';
import { SurveyFlow, type SurveyFlowProps } from './survey-flow.js';

export type OslFlowState = {
  /** The last version that compiled. It stays up while a later one has mistakes. */
  graph: FlowGraph | undefined;
  /** Why the text as it stands does not compile. */
  error: string | undefined;
};

/** Draws OSL as it is typed. Waits `delay` milliseconds for a pause between changes. */
export function useOslFlow(
  source: string | undefined,
  parser: HclParser | undefined,
  { delay = 200, ...options }: SurveyFlowOptions & { delay?: number } = {},
): OslFlowState {
  const [state, setState] = useState<OslFlowState>({ graph: undefined, error: undefined });
  const settings = useRef(options);
  useEffect(() => {
    settings.current = options;
  });
  const drawn = useRef(false);
  useEffect(() => {
    if (source === undefined) {
      drawn.current = false;
      setState({ graph: undefined, error: undefined });
      return;
    }
    if (!parser) return;
    let current = true;
    const timer = setTimeout(
      async () => {
        const { graph, error } = await flowFromOsl(source, parser, settings.current);
        if (!current) return;
        drawn.current ||= graph !== undefined;
        setState((last) => (graph ? { graph, error: undefined } : { ...last, error }));
      },
      drawn.current ? delay : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [source, parser, delay]);
  return state;
}

export type OslSurveyFlowProps = Omit<SurveyFlowProps, 'graph' | 'earlier'> & {
  /** The survey, as OSL. */
  source: string;
  /** An earlier version to compare it with, as OSL. */
  earlierSource?: string | undefined;
  /** Reads the HCL that OSL is written in. `createBrowserParser` from `@questra-ai/osl/browser-parser` makes one; until it has, leave this out. */
  parser: HclParser | undefined;
  options?: SurveyFlowOptions;
};

/** An OSL survey as a graph to explore, straight from its text. It fills its parent, which needs a height. */
export function OslSurveyFlow({ source, earlierSource, parser, options, ...props }: OslSurveyFlowProps) {
  const now = useOslFlow(source, parser, options);
  const earlier = useOslFlow(earlierSource, parser, options);
  if (!now.graph) {
    return (
      <div className={cx('oslf', props.className)} style={props.style} data-oslf-theme={props.theme}>
        <div className="oslf-empty" role="status">
          {now.error ? (
            <>
              <strong>The survey has mistakes to fix before it can be drawn</strong>
              <span className="oslf-muted">{now.error}</span>
            </>
          ) : (
            <span className="oslf-muted">Drawing the survey</span>
          )}
        </div>
      </div>
    );
  }
  const problem = now.error
    ? 'Showing the last version without mistakes'
    : earlier.error
      ? 'The earlier version has mistakes, so the comparison is off'
      : undefined;
  return (
    <SurveyFlow
      {...props}
      graph={now.graph}
      earlier={earlier.error ? undefined : earlier.graph}
      toolbar={
        <>
          {props.toolbar}
          {problem ? (
            <span role="status" className="oslf-warning" title={now.error ?? earlier.error}>
              {problem}
            </span>
          ) : null}
        </>
      }
    />
  );
}
