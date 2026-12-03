import Editor, { loader, type OnMount } from '@monaco-editor/react';
// Editor core + Monarch syntax colouring only: no language-service workers are needed for a read-only viewer.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';
import 'monaco-editor/esm/vs/basic-languages/monaco.contribution';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import { useEffect, useRef } from 'react';

// Monaco is bundled locally (no CDN) so the CSP stays strict and the app works offline.
self.MonacoEnvironment = { getWorker: () => new editorWorker() };
loader.config({ monaco });

monaco.editor.defineTheme('seance', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6f6380', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'B892FF' },
    { token: 'string', foreground: 'C9E3B8' },
    { token: 'number', foreground: 'F0C99A' },
    { token: 'type', foreground: '8FC7FF' },
    { token: 'function', foreground: 'E6D7FF' },
  ],
  colors: {
    'editor.background': '#08070B', 'editor.foreground': '#E4DCEF', 'editorLineNumber.foreground': '#3f3450', 'editorLineNumber.activeForeground': '#A779FF',
    'editor.selectionBackground': '#5522A866', 'editor.inactiveSelectionBackground': '#5522A833', 'editor.lineHighlightBackground': '#15101D',
    'editorCursor.foreground': '#A779FF', 'editorIndentGuide.background1': '#1a1325', 'scrollbarSlider.background': '#2D203F88', 'editorWidget.background': '#0E0B14',
    'editorGutter.background': '#08070B', 'minimap.background': '#08070B',
  },
});

const LANG: Record<string, string> = { csharp: 'csharp', shell: 'shell', plaintext: 'plaintext', ini: 'ini', makefile: 'plaintext', dockerfile: 'dockerfile', latex: 'plaintext', vue: 'html', solidity: 'sol', zig: 'plaintext', elixir: 'elixir' };

export interface Selection { startLine: number; endLine: number; text: string }

export function CodeView({ text, language, highlight, onSelection, onCursor }: {
  text: string; language: string | null; highlight?: { start: number; end: number } | null;
  onSelection?: (s: Selection | null) => void; onCursor?: (line: number) => void;
}) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decos = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);

  const mount: OnMount = (editor) => {
    editorRef.current = editor as unknown as monaco.editor.IStandaloneCodeEditor;
    decos.current = editor.createDecorationsCollection([]);
    editor.onDidChangeCursorSelection((e) => {
      const sel = e.selection;
      const model = editor.getModel();
      if (!model) return;
      onCursor?.(sel.positionLineNumber);
      if (sel.isEmpty()) { onSelection?.(null); return; }
      const start = sel.startLineNumber;
      const end = sel.endColumn === 1 && sel.endLineNumber > start ? sel.endLineNumber - 1 : sel.endLineNumber;
      const full = model.getValueInRange({ startLineNumber: start, startColumn: 1, endLineNumber: end, endColumn: model.getLineMaxColumn(end) });
      onSelection?.({ startLine: start, endLine: end, text: full });
    });
    applyHighlight();
  };

  const applyHighlight = () => {
    const ed = editorRef.current;
    if (!ed || !decos.current) return;
    if (!highlight) { decos.current.set([]); return; }
    decos.current.set([{ range: new monaco.Range(highlight.start, 1, highlight.end, 1), options: { isWholeLine: true, className: 'seance-highlight', linesDecorationsClassName: 'seance-gutter' } }]);
    ed.revealLinesInCenter(highlight.start, highlight.end, monaco.editor.ScrollType.Smooth);
  };

  useEffect(applyHighlight, [highlight?.start, highlight?.end, text]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Editor
      value={text}
      language={language ? LANG[language] ?? language : 'plaintext'}
      theme="seance"
      onMount={mount}
      options={{
        readOnly: true, domReadOnly: true, minimap: { enabled: true, scale: 1, renderCharacters: false }, fontFamily: 'JetBrains Mono', fontSize: 12.5,
        lineHeight: 20, scrollBeyondLastLine: false, renderLineHighlight: 'line', smoothScrolling: true, cursorBlinking: 'phase', contextmenu: false,
        padding: { top: 10 }, wordWrap: 'off', automaticLayout: true, links: false, occurrencesHighlight: 'off', stickyScroll: { enabled: true },
      }}
    />
  );
}
