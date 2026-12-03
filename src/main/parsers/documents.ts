import JSZip from 'jszip';
import Papa from 'papaparse';
import type { ParsedChunk, ParsedFile, Parser } from './types';
import { decodeText, markdownSections, paragraphChunks, stripXml } from './text';

const empty = (kind: ParsedFile['kind'], language: string | null, limitation: string): ParsedFile => ({ kind, language, chunks: [], symbols: [], imports: [], text: null, limitation });

export const markdownParser: Parser = {
  id: 'markdown',
  extensions: ['md', 'markdown', 'mdx', 'rst'],
  async parse(_a, buf) {
    const text = decodeText(buf);
    if (text === null) return empty('document', 'markdown', 'File looks binary.');
    return { kind: 'document', language: 'markdown', chunks: markdownSections(text), symbols: [], imports: [], text, limitation: null };
  },
};

export const textParser: Parser = {
  id: 'text',
  extensions: ['txt', 'text', 'log', 'readme', ''],
  async parse(_a, buf) {
    const text = decodeText(buf);
    if (text === null) return empty('other', null, 'File looks binary; contents not understood.');
    return { kind: 'document', language: 'plaintext', chunks: paragraphChunks(text), symbols: [], imports: [], text, limitation: null };
  },
};

export const pdfParser: Parser = {
  id: 'pdfjs',
  extensions: ['pdf'],
  async parse(_a, buf) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({
      data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
    }).promise;
    const chunks: ParsedChunk[] = [];
    const pages: string[] = [];
    let textPages = 0;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      let lastY: number | null = null;
      let line = '';
      const lines: string[] = [];
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5] as number;
        if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ''; }
        line += item.str;
        lastY = y;
        if (item.hasEOL) { lines.push(line); line = ''; lastY = null; }
      }
      if (line) lines.push(line);
      const pageText = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      pages.push(pageText);
      if (pageText) {
        textPages++;
        for (const c of paragraphChunks(pageText, p, `page ${p}`)) chunks.push({ ...c, kind: 'page', title: `Page ${p}` });
      }
      page.cleanup();
    }
    await doc.destroy();
    const limitation = textPages === 0
      ? 'No extractable text: this PDF is probably scanned images. OCR is not enabled.'
      : textPages < pages.length ? `${pages.length - textPages} of ${pages.length} pages had no extractable text (likely images).` : null;
    return { kind: 'document', language: 'pdf', chunks, symbols: [], imports: [], text: pages.map((t, i) => `--- Page ${i + 1} ---\n${t}`).join('\n\n'), limitation };
  },
};

export const docxParser: Parser = {
  id: 'mammoth',
  extensions: ['docx', 'docm'],
  async parse(_a, buf, ext) {
    const mammoth = await import('mammoth');
    const { value: html } = await mammoth.convertToHtml({ buffer: buf });
    // Convert the small HTML subset mammoth emits into markdown-ish text preserving headings and tables.
    const md = html
      .replace(/<h([1-6])[^>]*>(.*?)<\/h\1>/g, (_m, d: string, t: string) => `\n${'#'.repeat(Number(d))} ${stripXml(t)}\n`)
      .replace(/<tr>/g, '\n| ').replace(/<\/t[dh]>/g, ' | ')
      .replace(/<li>/g, '\n- ').replace(/<\/p>/g, '\n\n').replace(/<br\s*\/?>/g, '\n');
    const text = stripXml(md).replace(/\n{3,}/g, '\n\n').trim();
    return {
      kind: 'document', language: 'docx', chunks: markdownSections(text), symbols: [], imports: [], text,
      limitation: ext === 'docm' ? 'Macro-enabled document: text extracted only; macros are never executed.' : null,
    };
  },
};

async function zipText(zip: JSZip, name: string): Promise<string | null> {
  const f = zip.file(name);
  return f ? f.async('string') : null;
}

export const pptxParser: Parser = {
  id: 'pptx',
  extensions: ['pptx', 'pptm'],
  async parse(_a, buf, ext) {
    const zip = await JSZip.loadAsync(buf);
    const slides = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    const chunks: ParsedChunk[] = [];
    const all: string[] = [];
    for (const s of slides) {
      const n = Number(/(\d+)\.xml$/.exec(s)![1]);
      const xml = (await zipText(zip, s)) ?? '';
      const notes = (await zipText(zip, `ppt/notesSlides/notesSlide${n}.xml`)) ?? '';
      const text = stripXml(xml.replace(/<\/a:p>/g, '</a:p>\n')).replace(/\n{2,}/g, '\n').trim();
      const noteText = stripXml(notes).replace(/\n{2,}/g, '\n').trim();
      const body = noteText ? `${text}\n\nSpeaker notes:\n${noteText}` : text;
      all.push(`--- Slide ${n} ---\n${body}`);
      if (body) chunks.push({ kind: 'slide', title: `Slide ${n}${text ? `: ${text.split('\n')[0]!.slice(0, 80)}` : ''}`, text: body, startLine: null, endLine: null, page: n, locator: `slide ${n}` });
    }
    return {
      kind: 'document', language: 'pptx', chunks, symbols: [], imports: [], text: all.join('\n\n'),
      limitation: [chunks.length === 0 ? 'No text found on slides (images are not analysed).' : null, ext === 'pptm' ? 'Macros are never executed.' : null].filter(Boolean).join(' ') || null,
    };
  },
};

export const xlsxParser: Parser = {
  id: 'xlsx',
  extensions: ['xlsx', 'xlsm'],
  async parse(_a, buf, ext) {
    const zip = await JSZip.loadAsync(buf);
    const shared: string[] = [];
    const sst = await zipText(zip, 'xl/sharedStrings.xml');
    if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(stripXml(m[1]!));
    const wb = (await zipText(zip, 'xl/workbook.xml')) ?? '';
    const names = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1]!);
    const sheetFiles = Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    const chunks: ParsedChunk[] = [];
    const all: string[] = [];
    let formulas = 0;
    for (const [i, sf] of sheetFiles.entries()) {
      const xml = (await zipText(zip, sf)) ?? '';
      const sheetName = names[i] ?? `Sheet ${i + 1}`;
      const rows: string[] = [];
      for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const c of row[1]!.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const attrs = c[1]!;
          const inner = c[2] ?? '';
          if (/<f>/.test(inner)) formulas++;
          const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1] ?? '';
          cells.push(/t="s"/.test(attrs) ? shared[Number(v)] ?? '' : stripXml(v));
        }
        if (cells.some((c) => c.trim())) rows.push(cells.join('\t'));
        if (rows.length >= 5000) break;
      }
      all.push(`--- ${sheetName} ---\n${rows.join('\n')}`);
      for (let r = 0; r < rows.length; r += 40) {
        const header = r > 0 ? `${rows[0]}\n` : '';
        chunks.push({ kind: 'sheet', title: `${sheetName} rows ${r + 1}-${Math.min(rows.length, r + 40)}`, text: header + rows.slice(r, r + 40).join('\n'), startLine: r + 1, endLine: Math.min(rows.length, r + 40), page: null, locator: `sheet "${sheetName}"` });
      }
    }
    const notes = [formulas ? `${formulas} formula cells: cached values shown, formulas are not evaluated.` : null, ext === 'xlsm' ? 'Macros are never executed.' : null].filter(Boolean);
    return { kind: 'data', language: 'xlsx', chunks, symbols: [], imports: [], text: all.join('\n\n'), limitation: notes.join(' ') || null };
  },
};

export const csvParser: Parser = {
  id: 'csv',
  extensions: ['csv', 'tsv'],
  async parse(_a, buf, ext) {
    const text = decodeText(buf);
    if (text === null) return empty('data', 'csv', 'File looks binary.');
    const res = Papa.parse<string[]>(text, { delimiter: ext === 'tsv' ? '\t' : '', skipEmptyLines: true });
    const rows = res.data.slice(0, 20000);
    const header = rows[0]?.join(', ') ?? '';
    const chunks: ParsedChunk[] = [];
    for (let r = 1; r < rows.length; r += 50) {
      chunks.push({ kind: 'table', title: `Rows ${r + 1}-${Math.min(rows.length, r + 50)}`, text: `${header}\n${rows.slice(r, r + 50).map((x) => x.join(', ')).join('\n')}`, startLine: r + 1, endLine: Math.min(rows.length, r + 50), page: null, locator: null });
    }
    if (rows.length <= 1 && header) chunks.push({ kind: 'table', title: 'Header', text: header, startLine: 1, endLine: 1, page: null, locator: null });
    return { kind: 'data', language: 'csv', chunks, symbols: [], imports: [], text, limitation: res.data.length > 20000 ? 'Only the first 20,000 rows were indexed.' : null };
  },
};

export const notebookParser: Parser = {
  id: 'ipynb',
  extensions: ['ipynb'],
  async parse(_a, buf) {
    const text = decodeText(buf);
    if (text === null) return empty('code', 'python', 'File looks binary.');
    let nb: { cells?: Array<{ cell_type: string; source: string | string[] }>; metadata?: { kernelspec?: { language?: string } } };
    try { nb = JSON.parse(text); } catch { return empty('code', 'json', 'Notebook JSON is malformed.'); }
    const language = nb.metadata?.kernelspec?.language ?? 'python';
    const chunks: ParsedChunk[] = [];
    const parts: string[] = [];
    (nb.cells ?? []).forEach((cell, i) => {
      const src = Array.isArray(cell.source) ? cell.source.join('') : cell.source ?? '';
      parts.push(`# %% [${cell.cell_type}] cell ${i + 1}\n${src}`);
      if (src.trim()) chunks.push({ kind: 'cell', title: `Cell ${i + 1} (${cell.cell_type})`, text: src, startLine: null, endLine: null, page: null, locator: `cell ${i + 1}` });
    });
    return { kind: 'code', language, chunks, symbols: [], imports: [], text: parts.join('\n\n'), limitation: 'Cell outputs are not indexed; notebooks are never executed.' };
  },
};

export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'];
export const imageParser: Parser = {
  id: 'image',
  extensions: IMAGE_EXT,
  async parse() {
    return empty('image', null, 'Image preview only. OCR and multimodal analysis are not enabled, so the contents are not understood or searchable.');
  },
};
