import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FolderOpen, Moon, Sun } from 'lucide-react';
import type { FlowNode } from '@questra-ai/osl-flow';
import { OslSurveyFlow } from '@questra-ai/osl-flow/react/osl';
import type { EditorHandle } from './editor';
import { EXAMPLES } from './examples';
import type { OslParser } from './osl';
import logo from './questra.svg';
import logoReversed from './questra-reversed.svg';

// The editor is most of the page's weight, so the page shows before it.
const Editor = lazy(() => import('./editor').then((module) => ({ default: module.Editor })));
const loadOsl = async () => (await import('./osl')).loadOsl();

type Theme = 'light' | 'dark';
/** The version the graph is compared with, and what to call it. */
type Earlier = { source: string; label: string };

const TEXT_KEY = 'osl-playground:survey';
const THEME_KEY = 'osl-playground:theme';
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Without storage the page works the same and starts afresh next time.
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const FIRST = EXAMPLES[0]!;

export function App() {
  const [saved] = useState(() => recall(TEXT_KEY));
  const [source, setSource] = useState(saved ?? FIRST.source);
  const [earlier, setEarlier] = useState<Earlier>();
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [parser, setParser] = useState<OslParser>();
  const [failure, setFailure] = useState<string>();
  const [share, setShare] = useState(42);
  const editor = useRef<EditorHandle>(null);
  const surveyFile = useRef<HTMLInputElement>(null);
  const earlierFile = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    setFailure(undefined);
    loadOsl().then(
      (loaded) => setParser(() => loaded),
      (error: unknown) => setFailure(error instanceof Error ? error.message : String(error)),
    );
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const change = useCallback((text: string) => {
    setSource(text);
    remember(TEXT_KEY, text);
  }, []);
  const open = (text: string, compared?: Earlier) => {
    editor.current?.replace(text);
    setEarlier(compared);
  };
  const picked = (use: (text: string, name: string) => void) => async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (file) use(await file.text(), file.name);
    input.value = '';
  };
  const drop = async (event: DragEvent) => {
    const file = event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    open(await file.text());
  };
  const select = useCallback((step: FlowNode | null) => {
    // A condition has no name of its own. Its id starts with the element it is written on.
    const name = step?.names[0] ?? step?.id.replace(/^was:/, '').split(':')[0];
    if (name) editor.current?.reveal(name);
  }, []);
  const resize = (at: number) => setShare(Math.min(75, Math.max(20, at)));

  return (
    <div className="page">
      <header className="header">
        <a href="https://www.questra.ai" className="brand" aria-label="Questra">
          <img src={theme === 'dark' ? logoReversed : logo} alt="Questra" />
        </a>
        <h1>OSL Playground</h1>
        <nav aria-label="Project links">
          <a href="https://github.com/Questra-ai/open-survey-language">About OSL</a>
          <a href="https://github.com/Questra-ai/open-survey-flow">Source on GitHub</a>
        </nav>
        <button
          type="button"
          className="icon"
          aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'}
          onClick={() => {
            const next = theme === 'dark' ? 'light' : 'dark';
            setTheme(next);
            remember(THEME_KEY, next);
          }}
        >
          {theme === 'dark' ? <Sun aria-hidden size={18} /> : <Moon aria-hidden size={18} />}
        </button>
      </header>
      <main
        style={{ '--share': `${share}%` } as React.CSSProperties}
        onDragOver={(event) => event.preventDefault()}
        onDropCapture={(event) => void drop(event)}
      >
        <section className="code" aria-label="Survey code">
          <div className="bar">
            <select
              aria-label="Open an example"
              value=""
              onChange={(event) => {
                const example = EXAMPLES.find(({ name }) => name === event.target.value);
                if (example)
                  open(
                    example.source,
                    example.earlier === undefined ? undefined : { source: example.earlier, label: 'the first version' },
                  );
              }}
            >
              <option value="" disabled>
                Examples
              </option>
              {EXAMPLES.map(({ name }) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <button type="button" onClick={() => surveyFile.current?.click()}>
              <FolderOpen aria-hidden size={15} />
              Open a file
            </button>
            <input
              ref={surveyFile}
              type="file"
              accept=".osl,.hcl,.txt"
              hidden
              onChange={picked((text) => open(text))}
            />
          </div>
          <Suspense
            fallback={
              <div className="editor loading" role="status">
                Loading the editor
              </div>
            }
          >
            <Editor ref={editor} initial={source} theme={theme} onChange={change} />
          </Suspense>
          <p className="private">Your survey stays in this browser. Nothing is uploaded.</p>
        </section>
        <div
          className="divider"
          role="separator"
          tabIndex={0}
          aria-label="Width of the code"
          aria-orientation="vertical"
          aria-valuemin={20}
          aria-valuemax={75}
          aria-valuenow={Math.round(share)}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const { left, width } = event.currentTarget.parentElement!.getBoundingClientRect();
            resize(((event.clientX - left) / width) * 100);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') resize(share - 2);
            if (event.key === 'ArrowRight') resize(share + 2);
          }}
        />
        <section className="flow" aria-label="Survey flow">
          {failure ? (
            <div className="failure" role="alert">
              <strong>The OSL parser did not load</strong>
              <span>{failure}</span>
              <button type="button" onClick={load}>
                Try again
              </button>
            </div>
          ) : (
            <OslSurveyFlow
              source={source}
              parser={parser}
              earlierSource={earlier?.source}
              earlierLabel={earlier?.label}
              onSelect={select}
              toolbar={
                <select
                  className="compare"
                  aria-label="Compare with an earlier version"
                  value={earlier ? 'on' : 'off'}
                  onChange={(event) => {
                    if (event.target.value === 'off') setEarlier(undefined);
                    if (event.target.value === 'now')
                      setEarlier({
                        source,
                        label: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                      });
                    if (event.target.value === 'file') earlierFile.current?.click();
                  }}
                >
                  <option value={earlier ? 'on' : 'off'}>{earlier ? 'Comparing' : 'Compare'}</option>
                  <option value="now">Show changes I make from now on</option>
                  <option value="file">Compare with a file…</option>
                  {earlier ? <option value="off">Stop comparing</option> : null}
                </select>
              }
            />
          )}
          <input
            ref={earlierFile}
            type="file"
            accept=".osl,.hcl,.txt"
            hidden
            onChange={picked((text, name) => setEarlier({ source: text, label: name }))}
          />
        </section>
      </main>
    </div>
  );
}
