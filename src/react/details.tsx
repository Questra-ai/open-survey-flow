import type { FlowDifference, FlowElementChange, FlowStepChange } from '../changes.js';
import type { FlowCondition, FlowElement, FlowNode, FlowOption } from '../contracts.js';
import { ChevronRight, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FlowLink, FlowLinks } from '../view.js';
import { Button, cx } from './controls.js';
import { LOOKS, lookOf, REASONS, STATUS_LABEL } from './kinds.js';

const CONDITION_LABEL: Partial<Record<FlowNode['kind'], string>> = {
  branch: 'Continues to Yes when',
  terminate: 'Ends the survey when',
  skip: 'Skips when',
  mark: 'Recorded when',
  quota: 'Checked when',
  assignment: 'Assigned when',
  autoAnswer: 'Answered automatically when',
};

/** Everything the code says about one step, and the steps it depends on. */
export function FlowDetails({
  step,
  change,
  since,
  links,
  onOpen,
  onClose,
}: {
  step: FlowNode;
  /** How it differs from the version called `since`. */
  change: FlowStepChange | undefined;
  since: string;
  links: FlowLinks;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const look = LOOKS[lookOf(step)];
  const Icon = look.icon;
  const elements = step.elements ?? [];
  const [only] = elements;
  const label = ({ status }: FlowElementChange) => `${STATUS_LABEL[status]} since ${since}`;
  // One question on a screen of its own says it all here. On a shared screen each says its own.
  const differences = [
    ...(change?.differences ?? []),
    ...(elements.length === 1 ? (change?.elements.get(only!.name)?.differences ?? []) : []),
    ...(change?.gone ?? []).map(({ name, title }) => ({ what: 'No longer in the survey', before: `${name} ${title}` })),
  ];
  const uses = links.uses(step);
  const usedBy = links.usedBy(step);
  const heading =
    elements.length > 1 ? `${elements.length} on one screen` : (step.names[0] ?? step.fills?.name ?? look.label);
  const kind = elements.length === 1 ? elements[0]!.type : look.label;
  return (
    <>
      <header className={cx('oslf-details-head', `oslf-look-${lookOf(step)}`)}>
        <Icon aria-hidden className="oslf-ink" />
        <div className="oslf-grow">
          <h3 className="oslf-name oslf-truncate">{heading}</h3>
          {kind === heading ? null : <p className="oslf-muted">{kind}</p>}
        </div>
        <Button icon aria-label="Close details" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>
      <div className="oslf-details-body">
        {change && (differences.length || change.status === 'added' || change.status === 'removed') ? (
          <Differences label={label(change)} differences={differences} />
        ) : null}
        {step.unreachable ? <p className="oslf-danger">No route through the survey leads here.</p> : null}
        {step.condition ? (
          <Condition label={CONDITION_LABEL[step.kind] ?? 'Shown when'} condition={step.condition} />
        ) : null}
        {step.message ? (
          <Field label="Closing message">
            <p>{step.message}</p>
          </Field>
        ) : null}
        {step.fills ? (
          <Field label={`Answer given to ${step.fills.name}`}>
            <p>{step.fills.answer}</p>
          </Field>
        ) : null}
        {step.assigns ? <Assignment {...step.assigns} /> : null}
        {step.expression ? (
          <Field
            label={
              step.kind === 'loop' ? 'Repeats over' : step.kind === 'assignment' ? 'Chosen from' : 'Worked out from'
            }
          >
            <Code>{step.expression}</Code>
          </Field>
        ) : null}
        {elements.map((element) => (
          <Element
            key={element.name}
            element={element}
            named={elements.length > 1}
            change={elements.length > 1 && change?.status !== 'added' ? change?.elements.get(element.name) : undefined}
            label={label}
          />
        ))}
        {step.leastFill ? (
          <Field label="How a cell is chosen">
            <p>Each respondent gets one matching cell, the one with the smallest share of its limit filled.</p>
          </Field>
        ) : null}
        {step.period ? <p className="oslf-muted">Counts start over each {step.period}.</p> : null}
        {step.cells?.length ? (
          <Field label="Quota cells">
            <ul className="oslf-table">
              {step.cells.map((cell) => (
                <li key={cell.name}>
                  <span className="oslf-between">
                    <span className="oslf-name oslf-truncate">{cell.name}</span>
                    <span>{cell.limit}</span>
                  </span>
                  <span className="oslf-muted oslf-block">{cell.condition.text}</span>
                </li>
              ))}
            </ul>
          </Field>
        ) : null}
        <Links label="Uses" tone="uses" links={uses} onOpen={onOpen} />
        <Links label="Used by" tone="used-by" links={usedBy} onOpen={onOpen} />
      </div>
    </>
  );
}

function Element({
  element,
  named,
  change,
  label,
}: {
  element: FlowElement;
  named: boolean;
  change: FlowElementChange | undefined;
  label: (change: FlowElementChange) => string;
}) {
  return (
    <section className="oslf-element">
      <div>
        {named ? (
          <p className="oslf-between">
            <span className="oslf-name oslf-truncate">{element.name}</span>
            <span className="oslf-muted">{element.type}</span>
          </p>
        ) : null}
        <p>{element.title || <span className="oslf-muted">No wording</span>}</p>
      </div>
      {change ? <Differences label={label(change)} differences={change.differences} /> : null}
      {element.condition ? <Condition label="Shown when" condition={element.condition} /> : null}
      {element.shuffledIn ? <p className="oslf-muted">Its place on the screen is random.</p> : null}
      {element.autoAnswer ? (
        <>
          {element.autoAnswer.condition ? (
            <Condition label="Answered automatically, not shown, when" condition={element.autoAnswer.condition} />
          ) : (
            <p className="oslf-muted">Always answered automatically, so respondents never see it.</p>
          )}
          <Field label="Answer given">
            <p>{element.autoAnswer.answer}</p>
          </Field>
        </>
      ) : null}
      <Options label="Rows" options={element.rows} order={element.rowOrder} />
      <Options label="Options" options={element.options} order={element.optionOrder} />
      {element.dynamicOptions ? (
        <p className="oslf-muted">
          The list is worked out from earlier answers.
          {!element.options && element.optionOrder ? ` Order of the options: ${element.optionOrder}.` : ''}
          {!element.rows && element.rowOrder ? ` Order of the rows: ${element.rowOrder}.` : ''}
        </p>
      ) : null}
    </section>
  );
}

/** What was, struck through, over what is. */
function Differences({ label, differences }: { label: string; differences: FlowDifference[] }) {
  return (
    <section className="oslf-differences">
      <h4>{label}</h4>
      {differences.length ? (
        <dl>
          {differences.map(({ what, before, after }, index) => (
            // The same words can come up twice, as with two options added.
            <div key={index}>
              <dt>{what}</dt>
              {before === undefined ? null : (
                <dd className="oslf-before">
                  <span className="oslf-hidden">Before: </span>
                  {before}
                </dd>
              )}
              {after === undefined ? null : (
                <dd className="oslf-after">
                  <span className="oslf-hidden">Now: </span>
                  {after}
                </dd>
              )}
              {before === undefined && after === undefined && !/(added|removed|order)$/.test(what) ? (
                <dd>Changed in the code</dd>
              ) : null}
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function Assignment({ method, count, balanceOn }: NonNullable<FlowNode['assigns']>) {
  const items = count === 1 ? 'one item' : `${count} items`;
  return (
    <Field label="How it is chosen">
      <p>
        {method === 'random'
          ? `Each respondent gets ${items}, drawn at random.`
          : `Each respondent gets ${items}, those given to the fewest respondents so far.`}
      </p>
      {balanceOn.length ? (
        <>
          <p>Counted separately for each combination of:</p>
          <ul className="oslf-bullets">
            {balanceOn.map((category) => (
              <li key={category}>{category}</li>
            ))}
          </ul>
        </>
      ) : null}
    </Field>
  );
}

function Options({
  label,
  options,
  order,
}: {
  label: string;
  options: FlowOption[] | undefined;
  order: string | undefined;
}) {
  if (!options?.length) return null;
  return (
    <Fold label={`${label} (${options.length})`} open={options.length <= 12}>
      {order ? <p className="oslf-muted">Order: {order}</p> : null}
      <ul className="oslf-table">
        {options.map((option) => (
          <li key={option.value}>
            <span className="oslf-option">
              <span className="oslf-code oslf-truncate">{option.value}</span>
              <span className="oslf-grow">{option.label}</span>
              {order && option.fixed ? <span className="oslf-muted">Stays in place</span> : null}
              {option.ends ? <span className="oslf-danger">Ends survey</span> : null}
            </span>
            {option.when ? <span className="oslf-option-when">Shown when {option.when.text}</span> : null}
          </li>
        ))}
      </ul>
    </Fold>
  );
}

function Condition({ label, condition }: { label: string; condition: FlowCondition }) {
  return (
    <Field label={label}>
      <p>{condition.text}</p>
      {condition.expression !== condition.text ? (
        <Fold label="As code">
          <Code>{condition.expression}</Code>
        </Fold>
      ) : null}
    </Field>
  );
}

function Links({
  label,
  tone,
  links,
  onOpen,
}: {
  label: string;
  tone: string;
  links: FlowLink[];
  onOpen: (id: string) => void;
}) {
  if (links.length === 0) return null;
  return (
    <Field
      label={
        <>
          <span aria-hidden className={cx('oslf-dot', `oslf-dot-${tone}`)} />
          {label} ({links.length})
        </>
      }
    >
      <ul className="oslf-links">
        {links.map(({ name, node, uses }) => (
          <li key={node?.id ?? name}>
            <button type="button" disabled={!node} onClick={() => node && onOpen(node.id)}>
              <span className={cx('oslf-truncate oslf-grow', node?.names.length !== 0 && 'oslf-name')}>{name}</span>
              <span className="oslf-muted">{uses.map((use) => REASONS[use]).join(', ')}</span>
            </button>
          </li>
        ))}
      </ul>
    </Field>
  );
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <section className="oslf-field">
      <h4>{label}</h4>
      {children}
    </section>
  );
}

function Fold({ label, open, children }: { label: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="oslf-fold">
      <summary>
        <ChevronRight aria-hidden />
        {label}
      </summary>
      <div>{children}</div>
    </details>
  );
}

function Code({ children }: { children: string }) {
  return <pre className="oslf-pre">{children}</pre>;
}
