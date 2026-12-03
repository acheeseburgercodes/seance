import type { FileRecord } from '@shared/types';

export interface ParsedChunk {
  kind: 'code' | 'symbol' | 'section' | 'page' | 'slide' | 'sheet' | 'cell' | 'paragraph' | 'equation' | 'table';
  title: string | null;
  text: string;
  startLine: number | null;
  endLine: number | null;
  page: number | null;
  locator: string | null;
}

export interface ParsedSymbol {
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
  parent: string | null;
  exported: boolean;
}

export interface ParsedImport {
  specifier: string;
  names: string[];
}

export interface ParsedFile {
  kind: FileRecord['kind'];
  language: string | null;
  chunks: ParsedChunk[];
  symbols: ParsedSymbol[];
  imports: ParsedImport[];
  limitation: string | null;
  /** Full plain text if the format is textual (code, markdown); used by read_file_range. */
  text: string | null;
}

export interface Parser {
  id: string;
  extensions: string[];
  parse(absPath: string, buffer: Buffer, ext: string): Promise<ParsedFile>;
}
