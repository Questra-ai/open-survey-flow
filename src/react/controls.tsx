/** The few controls the viewer needs, without a component library. */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { useReactFlow } from '@xyflow/react';
import { ChevronDown, ChevronUp, Maximize, Minus, Plus, Search, TriangleAlert } from 'lucide-react';
import type { FlowChangeItem } from '../changes.js';
import type { FlowGraph } from '../contracts.js';
import { LOOKS, lookOf, STATUS_LABEL } from './kinds.js';

export const cx = (...parts: (string | false | undefined)[]): string => parts.filter(Boolean).join(' ');

export function Button({
  variant = 'ghost',
  icon,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'ghost' | 'outline'; icon?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cx('oslf-button', `oslf-button-${variant}`, icon && 'oslf-button-icon', className)}
    />
  );
}
const IconButton = ({ label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <Button icon aria-label={label} title={label} {...props} />
);

/** A button and what it opens. Closes on Escape, on a press outside, and when `children` calls `close`. */
function Popover({
  trigger,
  className,
  variant,
  label,
  children,
}: {
  trigger: ReactNode;
  className?: string;
  variant?: 'ghost' | 'outline';
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Element)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  // Kept inside the viewer, however narrow it is.
  useLayoutEffect(() => {
    const viewer = root.current?.closest('.oslf')?.getBoundingClientRect();
    const box = content.current?.getBoundingClientRect();
    if (viewer && box)
      content.current!.style.translate = `${Math.max(viewer.left + 8 - box.left, Math.min(0, viewer.right - 8 - box.right))}px 0`;
  }, [open]);
  const close = () => {
    setOpen(false);
    root.current?.querySelector('button')?.focus();
  };
  return (
    <div
      ref={root}
      className="oslf-popover-root"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Button
        variant={variant ?? 'ghost'}
        className={className}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </Button>
      {open ? (
        <div ref={content} id={id} role="dialog" aria-label={label} className="oslf-popover">
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export function JumpTo({ graph, onOpen }: { graph: FlowGraph; onOpen: (id: string) => void }) {
  return (
    <Popover
      label="Jump to a question"
      variant="outline"
      className="oslf-jump"
      trigger={
        <>
          <Search aria-hidden />
          Jump to a question
        </>
      }
    >
      {(close) => (
        <Places
          graph={graph}
          onOpen={(id) => {
            close();
            onOpen(id);
          }}
        />
      )}
    </Popover>
  );
}

function Places({ graph, onOpen }: { graph: FlowGraph; onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const places = useMemo(
    () =>
      graph.nodes.flatMap((node) => {
        if (node.elements)
          return node.elements.map((element) => ({
            key: `${node.id}/${element.name}`,
            id: node.id,
            name: element.name,
            title: element.title,
            look: lookOf(node),
          }));
        return node.names[0]
          ? [
              {
                key: node.id,
                id: node.id,
                name: node.names[0],
                title: node.title === node.names[0] || node.kind === 'calculation' ? '' : node.title,
                look: lookOf(node),
              },
            ]
          : [];
      }),
    [graph],
  );
  const found = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return places;
    // A name that starts with the search comes first, then any wording that contains it.
    const named = places.filter(({ name }) => name.toLowerCase().startsWith(query));
    return [
      ...named,
      ...places.filter(
        (place) => !named.includes(place) && `${place.name} ${place.title}`.toLowerCase().includes(query),
      ),
    ];
  }, [places, search]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  // Newer browsers return a promise from this, which must not become the effect's cleanup.
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [id, at]);
  return (
    <>
      <input
        ref={input}
        type="text"
        className="oslf-search"
        placeholder="Name or wording"
        value={search}
        role="combobox"
        aria-expanded
        aria-controls={id}
        aria-label="Name or wording"
        aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
        onChange={(event) => {
          setSearch(event.target.value);
          setAt(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && found[at]) onOpen(found[at].id);
          else if (event.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1));
          else if (event.key === 'ArrowUp') setAt(Math.max(at - 1, 0));
          else return;
          event.preventDefault();
        }}
      />
      <ul id={id} role="listbox" aria-label="Questions and steps" className="oslf-list oslf-places">
        {found.map((place, index) => {
          const { icon: Icon } = LOOKS[place.look];
          return (
            <li
              key={place.key}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === at}
              className={cx('oslf-place', `oslf-look-${place.look}`)}
              onPointerMove={() => setAt(index)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onOpen(place.id)}
            >
              <Icon aria-hidden className="oslf-ink" />
              <span className="oslf-name">{place.name}</span>
              <span className="oslf-muted oslf-truncate">{place.title}</span>
            </li>
          );
        })}
      </ul>
      {found.length ? null : <p className="oslf-muted oslf-none">Nothing in the survey matches.</p>}
    </>
  );
}

/** How many changes there are, all of them in a list, and a way through them one by one. */
export function ChangeList({
  items,
  since,
  selectedId,
  onOpen,
}: {
  items: readonly FlowChangeItem[];
  since: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
}) {
  if (items.length === 0) return <span className="oslf-muted">No changes to the flow since {since}</span>;
  const stops = [...new Set(items.map(({ id }) => id))];
  const at = selectedId === null ? -1 : stops.indexOf(selectedId);
  const go = (by: 1 | -1) =>
    onOpen(stops[at === -1 ? (by === 1 ? 0 : stops.length - 1) : (at + by + stops.length) % stops.length]!);
  return (
    <div className="oslf-row">
      <Popover
        label={`Changes since ${since}`}
        trigger={`${items.length} ${items.length === 1 ? 'change' : 'changes'} since ${since}`}
      >
        {(close) => (
          <ul className="oslf-list">
            {items.map(({ key, id, name, title, status, differences, node }) => (
              <li key={`${key}/${status}`}>
                <button
                  type="button"
                  className="oslf-change"
                  onClick={() => {
                    close();
                    onOpen(id);
                  }}
                >
                  <span className={cx('oslf-badge', `oslf-is-${status}`)}>{STATUS_LABEL[status]}</span>
                  <span className="oslf-grow">
                    <span className="oslf-truncate oslf-block">
                      {name ? <span className="oslf-name">{name} </span> : null}
                      {node.kind === 'start' ? 'Survey settings' : title}
                    </span>
                    {differences.length ? (
                      <span className="oslf-muted oslf-block">
                        {[...new Set(differences.map(({ what }) => what))].join(', ')}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Popover>
      <IconButton label="Previous change" onClick={() => go(-1)}>
        <ChevronUp aria-hidden />
      </IconButton>
      <IconButton label="Next change" onClick={() => go(1)}>
        <ChevronDown aria-hidden />
      </IconButton>
    </div>
  );
}

export function Notes({ notes }: { notes: readonly string[] }) {
  return (
    <Popover
      label="Parts that are not exact"
      className="oslf-warning"
      trigger={
        <>
          <TriangleAlert aria-hidden />
          {notes.length === 1 ? '1 part not exact' : `${notes.length} parts not exact`}
        </>
      }
    >
      {() => (
        <div className="oslf-notes">
          <p>
            <strong>The survey does more here than the graph can show</strong>
          </p>
          <ul>
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </Popover>
  );
}

export function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="oslf-toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

export function ViewControls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  return (
    <div className="oslf-row oslf-view">
      <IconButton label="Zoom out" onClick={() => void zoomOut()}>
        <Minus aria-hidden />
      </IconButton>
      <IconButton label="Zoom in" onClick={() => void zoomIn()}>
        <Plus aria-hidden />
      </IconButton>
      <IconButton label="Show the whole survey" onClick={() => void fitView()}>
        <Maximize aria-hidden />
      </IconButton>
    </div>
  );
}
