import type { ParsedChunk } from './types';

export function decodeText(buf: Buffer): string | null {
  const head = buf.subarray(0, Math.min(buf.length, 8192));
  if (head.includes(0)) return null; // binary
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text.replace(/\r\n?/g, '\n');
}

/** Splits text into line windows with a small overlap. Line numbers are 1-based and inclusive. */
export function windowLines(text: string, size = 60, overlap = 6, baseLine = 1, title: string | null = null): ParsedChunk[] {
  const lines = text.split('\n');
  const out: ParsedChunk[] = [];
  for (let start = 0; start < lines.length; start += size - overlap) {
    const slice = lines.slice(start, start + size);
    const body = slice.join('\n');
    if (body.trim()) {
      out.push({ kind: 'code', title, text: body, startLine: baseLine + start, endLine: baseLine + start + slice.length - 1, page: null, locator: null });
    }
    if (start + size >= lines.length) break;
  }
  return out;
}

/** Markdown: one chunk per heading section, preserving the heading path and line numbers. */
export function markdownSections(text: string): ParsedChunk[] {
  const lines = text.split('\n');
  const chunks: ParsedChunk[] = [];
  const pathStack: string[] = [];
  let start = 0;
  let title: string | null = null;
  let inFence = false;
  const flush = (end: number) => {
    const body = lines.slice(start, end).join('\n');
    if (body.trim()) {
      for (const c of splitLong(body, start + 1, title)) chunks.push(c);
    }
  };
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const m = !inFence ? /^(#{1,6})\s+(.*)$/.exec(line) : null;
    if (m) {
      flush(i);
      const depth = m[1]!.length;
      pathStack.length = depth - 1;
      pathStack[depth - 1] = m[2]!.trim();
      title = pathStack.filter(Boolean).join(' › ');
      start = i;
    }
  });
  flush(lines.length);
  return chunks.map((c) => (/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/.test(c.text) ? { ...c, kind: 'equation' as const } : c));
}

function splitLong(body: string, firstLine: number, title: string | null): ParsedChunk[] {
  const lineCount = body.split('\n').length;
  if (lineCount <= 80) {
    return [{ kind: 'section', title, text: body, startLine: firstLine, endLine: firstLine + lineCount - 1, page: null, locator: null }];
  }
  return windowLines(body, 70, 5, firstLine, title).map((c) => ({ ...c, kind: 'section' as const }));
}

/** Plain prose: paragraph groups of ~1500 characters, keeping line numbers. */
export function paragraphChunks(text: string, page: number | null = null, locator: string | null = null): ParsedChunk[] {
  const lines = text.split('\n');
  const out: ParsedChunk[] = [];
  let buf: string[] = [];
  let startLine = 1;
  const flush = (endLine: number) => {
    const body = buf.join('\n').trim();
    if (body) out.push({ kind: page ? 'page' : 'paragraph', title: null, text: body, startLine, endLine, page, locator });
    buf = [];
  };
  lines.forEach((line, i) => {
    if (buf.length === 0) startLine = i + 1;
    buf.push(line);
    const size = buf.reduce((n, l) => n + l.length, 0);
    if ((line.trim() === '' && size > 1200) || size > 2400) flush(i + 1);
  });
  flush(lines.length);
  return out;
}

export function stripXml(xml: string): string {
  return xml
    .replace(/<a:br\/>|<w:br\/>|<\/a:p>|<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
