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
    'editor.background': '#0c0c0e', 'editor.foreground': '#d6d6dc', 'editorLineNumber.foreground': '#3f3450', 'editorLineNumber.activeForeground': '#b4a5ff',
    'editor.selectionBackground': '#3b346666', 'editor.inactiveSelectionBackground': '#3b346633', 'editor.lineHighlightBackground': '#17171a',
    'editorCursor.foreground': '#b4a5ff', 'editorIndentGuide.background1': '#1a1a1e', 'scrollbarSlider.background': '#26262b88', 'editorWidget.background': '#111113',
    'editorGutter.background': '#0c0c0e', 'minimap.background': '#0c0c0e',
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
