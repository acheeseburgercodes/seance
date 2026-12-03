import { codeParser, plainCodeParser } from './code';
import { csvParser, docxParser, imageParser, markdownParser, notebookParser, pdfParser, pptxParser, textParser, xlsxParser } from './documents';
import type { ParsedFile, Parser } from './types';

/** Modular parser registry. New formats register here; unknown formats return an honest limitation. */
export class ParserRegistry {
  private byExt = new Map<string, Parser>();

  constructor(parsers: Parser[] = DEFAULT_PARSERS) {
    for (const p of parsers) this.register(p);
  }

  register(p: Parser): void {
    for (const ext of p.extensions) this.byExt.set(ext, p);
  }

  extOf(relPath: string): string {
    const name = relPath.split('/').pop()!.toLowerCase();
    if (name === 'dockerfile' || name === 'makefile') return name;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1) : '';
  }

  supports(ext: string): boolean {
    return this.byExt.has(ext);
  }

  async parse(absPath: string, buffer: Buffer, ext: string): Promise<ParsedFile> {
    const parser = this.byExt.get(ext);
    if (!parser) {
      return { kind: 'other', language: null, chunks: [], symbols: [], imports: [], text: null, limitation: `No parser for ".${ext || '(none)'}" files; contents are not understood.` };
    }
    return parser.parse(absPath, buffer, ext);
  }
}

export const DEFAULT_PARSERS: Parser[] = [
  textParser, plainCodeParser, codeParser, markdownParser, pdfParser, docxParser, pptxParser, xlsxParser, csvParser, notebookParser, imageParser,
];
