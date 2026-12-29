import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { monaco } from './osl';

export type EditorHandle = {
  /** Replaces the text as one step that can be undone. */
  replace: (text: string) => void;
  /** Goes to where an element is declared, if it is. */
  reveal: (name: string) => void;
};
type Problem = { message: string; error: boolean; line: number; column: number };

export function Editor({
  initial,
  theme,
  onChange,
  ref,
}: {
  initial: string;
  theme: 'light' | 'dark';
  onChange: (text: string) => void;
  ref: Ref<EditorHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const start = useRef({ initial, onChange });

  useEffect(() => {
    const model = monaco.editor.createModel(start.current.initial, 'osl');
    const created = monaco.editor.create(container.current!, {
      model,
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: "'JetBrains Mono Variable', monospace",
      fontSize: 13,
      lineHeight: 21,
      padding: { top: 12, bottom: 12 },
      scrollBeyondLastLine: false,
      tabSize: 2,
      fixedOverflowWidgets: true,
      wordWrap: 'on',
      wrappingIndent: 'indent',
      ariaLabel: 'Survey in Open Survey Language',
      stickyScroll: { enabled: false },
      renderLineHighlight: 'line',
      overviewRulerBorder: false,
    });
    editor.current = created;
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
    const listeners = [
      model.onDidChangeContent(() => start.current.onChange(model.getValue())),
      monaco.editor.onDidChangeMarkers((changed) => {
        if (!changed.some((uri) => uri.toString() === model.uri.toString())) return;
        setProblems(
          monaco.editor
            .getModelMarkers({ resource: model.uri })
            .map((marker) => ({
              message: marker.message,
              error: marker.severity === monaco.MarkerSeverity.Error,
              line: marker.startLineNumber,
              column: marker.startColumn,
            }))
            .sort((a, b) => Number(b.error) - Number(a.error) || a.line - b.line),
        );
      }),
    ];
    return () => {
      listeners.forEach((listener) => listener.dispose());
      created.dispose();
      model.dispose();
    };
  }, []);
  useEffect(() => {
    monaco.editor.setTheme(`questra-${theme}`);
  }, [theme]);

  const goTo = (line: number, column: number) => {
    editor.current?.setPosition({ lineNumber: line, column });
    editor.current?.revealLineInCenter(line, monaco.editor.ScrollType.Smooth);
  };
  useImperativeHandle(
    ref,
    () => ({
      replace(text) {
        const model = editor.current?.getModel();
        if (!model) return;
        model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null);
        goTo(1, 1);
        editor.current?.setScrollTop(0);
      },
      reveal(name) {
        const [found] =
          editor.current
            ?.getModel()
            ?.findMatches(`^\\s*[A-Za-z]+\\s+"${name.replace(/[^\w-]/g, '\\$&')}"`, false, true, true, null, false) ??
          [];
        if (found) goTo(found.range.startLineNumber, found.range.startColumn);
      },
    }),
    [],
  );

  const errors = problems.filter(({ error }) => error).length;
  const count = [
    errors ? `${errors} ${errors === 1 ? 'error' : 'errors'}` : '',
    problems.length > errors
      ? `${problems.length - errors} ${problems.length - errors === 1 ? 'warning' : 'warnings'}`
      : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      <div ref={container} className="editor" />
      <div className="problems" role="region" aria-label="Problems in the survey">
        <p className="problems-count" role="status" data-state={errors ? 'error' : problems.length ? 'warning' : 'ok'}>
          {count || 'No problems found'}
        </p>
        {problems.length ? (
          <ul>
            {problems.slice(0, 50).map((problem, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => {
                    goTo(problem.line, problem.column);
                    editor.current?.focus();
                  }}
                >
                  <span className="problem-line">Line {problem.line}</span>
                  <span>{problem.message}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}
