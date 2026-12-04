import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';
import { memo, useEffect, useMemo, useRef } from 'react';
import type { SourceRef, VerifiedCitation } from '@shared/types';

marked.setOptions({ gfm: true, breaks: false });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function parseRef(raw: string): SourceRef | null {
  const page = /^(.+?)#page=(\d+)$/.exec(raw);
  if (page) return { relPath: page[1]!, page: Number(page[2]) };
  const lines = /^(.+?):(\d+)(?:\s*-\s*(\d+))?$/.exec(raw);
  if (lines) return { relPath: lines[1]!, startLine: Number(lines[2]), endLine: Number(lines[3] ?? lines[2]) };
  return /[./]/.test(raw) && !/\s/.test(raw) ? { relPath: raw } : null;
}

/** Converts untrusted model Markdown into sanitised HTML with KaTeX maths and citation chips. */
export function renderMarkdown(md: string, citations: VerifiedCitation[] = []): string {
  const slots: string[] = [];
  const slot = (html: string) => `\u0000${slots.push(html) - 1}\u0000`;
  const statusOf = (r: SourceRef) => citations.find((c) => c.relPath === r.relPath && (c.startLine ?? 0) === (r.startLine ?? 0) && (c.page ?? 0) === (r.page ?? 0))?.status;
  let text = md
    // display maths
    .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_m, a: string | undefined, b: string | undefined) => slot(katex.renderToString((a ?? b ?? '').trim(), { displayMode: true, throwOnError: false, trust: false, strict: 'ignore' })))
    // inline maths (avoid currency like "$5 and $6")
    .replace(/(?<![\\$\w])\$(?!\s)([^$\n]{1,300}?)(?<!\s)\$(?![\w$])/g, (_m, a: string) => slot(katex.renderToString(a, { displayMode: false, throwOnError: false, trust: false, strict: 'ignore' })))
    .replace(/\\\((.+?)\\\)/g, (_m, a: string) => slot(katex.renderToString(a, { throwOnError: false, trust: false, strict: 'ignore' })))
    // citations
    .replace(/\[\[([^\]\n]+?)\]\]/g, (m, raw: string) => {
      const ref = parseRef(raw.trim());
      if (!ref) return m;
      const label = ref.startLine ? `${ref.relPath.split('/').pop()}:${ref.startLine}${ref.endLine && ref.endLine !== ref.startLine ? `–${ref.endLine}` : ''}` : ref.page ? `${ref.relPath.split('/').pop()} p.${ref.page}` : ref.relPath.split('/').pop()!;
      const st = statusOf(ref);
      return slot(`<span class="cite" role="link" tabindex="0" data-ref="${esc(JSON.stringify(ref))}" data-status="${st ?? ''}" title="${esc(raw)}${st && st !== 'verified' ? ` — ${st.replace('_', ' ')}` : ''}">${esc(label)}</span>`);
    });
  let html = marked.parse(text, { async: false }) as string;
  html = html.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => slots[Number(i)] ?? '');
  text = '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    ADD_ATTR: ['data-ref', 'data-status', 'tabindex', 'role', 'aria-hidden'],
    FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'button', 'object', 'embed'],
    FORBID_ATTR: ['onerror', 'onclick', 'onload'],
  });
}

let mermaidReady: Promise<typeof import('mermaid').default> | null = null;
const loadMermaid = () => {
  mermaidReady ??= import('mermaid').then((m) => {
    m.default.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: 'Inter',
      themeVariables: { background: '#0b0b0d', primaryColor: '#1a1a1e', primaryTextColor: '#ececef', primaryBorderColor: '#9d8cf2', lineColor: '#b4a5ff', secondaryColor: '#17171a', tertiaryColor: '#111113' },
    });
    return m.default;
  });
  return mermaidReady;
};
let mermaidSeq = 0;

export const Markdown = memo(function Markdown({ text, citations, onCite, className }: { text: string; citations?: VerifiedCitation[]; onCite?: (r: SourceRef) => void; className?: string }) {
  const html = useMemo(() => renderMarkdown(text, citations), [text, citations]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const blocks = [...el.querySelectorAll<HTMLElement>('pre > code.language-mermaid')];
    if (!blocks.length) return;
    let cancelled = false;
    void loadMermaid().then(async (mermaid) => {
      for (const code of blocks) {
        if (cancelled) return;
        try {
          const { svg } = await mermaid.render(`mmd-${++mermaidSeq}`, code.textContent ?? '');
          const holder = document.createElement('div');
          holder.className = 'my-3 overflow-auto rounded-lg border border-rim bg-[#0b0b0d] p-3';
          holder.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['foreignObject'] });
          code.parentElement?.replaceWith(holder);
        } catch {
          code.parentElement?.setAttribute('title', 'Diagram could not be rendered');
        }
      }
    });
    return () => { cancelled = true; };
  }, [html]);

  const activate = (target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest?.('.cite') as HTMLElement | null;
    if (!el || !onCite) return;
    try { onCite(JSON.parse(el.dataset.ref ?? '') as SourceRef); } catch { /* ignore */ }
  };

  return (
    <div ref={ref} className={`manuscript ${className ?? ''}`} onClick={(e) => activate(e.target)} onKeyDown={(e) => e.key === 'Enter' && activate(e.target)}
      // eslint-disable-next-line react/no-danger -- sanitised by DOMPurify above
      dangerouslySetInnerHTML={{ __html: html }} />
  );
});
