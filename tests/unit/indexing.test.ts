import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { IndexProgress } from '../../src/shared/types';
import { ParserRegistry } from '../../src/main/parsers/registry';
import { SAMPLE_PROJECT, makeServices, tempDir, waitFor, writeTree } from './helpers';

describe('indexing, retrieval and change detection', () => {
  const root = tempDir('proj-');
  writeTree(root, SAMPLE_PROJECT);
  const { s, events } = makeServices();
  let wsId = '';

  beforeAll(async () => {
    const ws = s.workspaces.create({ name: 'Sample', type: 'code', icon: 'sigil', description: '', rootPath: root, topic: null });
    wsId = ws.id;
    s.indexer.start(wsId);
    await waitFor(() => events.some((e) => e.event === 'index.progress' && (e.payload as IndexProgress).state === 'done'));
  });
  afterAll(() => s.dispose());

  it('indexes supported files and excludes sensitive and dependency files', () => {
    const files = (s.db.prepare('SELECT rel_path, status FROM files WHERE workspace_id = ?').all(wsId) as Array<{ rel_path: string; status: string }>).map((f) => f.rel_path);
    expect(files).toContain('src/auth.ts');
    expect(files).toContain('tools/report.py');
    expect(files).not.toContain('.env');
    expect(files.some((f) => f.startsWith('node_modules'))).toBe(false);
    expect(files.some((f) => f.includes('id_rsa'))).toBe(false);
  });

  it('extracts symbols with line numbers from the syntax tree', () => {
    const syms = s.db.prepare("SELECT name, kind, start_line, end_line, exported FROM symbols WHERE workspace_id = ? ORDER BY name").all(wsId) as Array<{ name: string; kind: string; start_line: number; end_line: number; exported: number }>;
    const login = syms.find((x) => x.name === 'loginUser');
    expect(login).toMatchObject({ kind: 'function', start_line: 4, end_line: 8, exported: 1 });
    expect(syms.find((x) => x.name === 'Session')?.kind).toBe('class');
    expect(syms.find((x) => x.name === 'isValid')?.kind).toBe('method');
    expect(syms.find((x) => x.name === 'build_report')).toBeTruthy();
    expect(syms.find((x) => x.name === 'Reporter')?.kind).toBe('class');
  });

  it('resolves relative imports statically', () => {
    const imps = s.db.prepare('SELECT f.rel_path src, i.specifier, i.resolved_rel_path dst FROM imports i JOIN files f ON f.id = i.file_id WHERE i.workspace_id = ?').all(wsId) as Array<{ src: string; specifier: string; dst: string | null }>;
    expect(imps).toContainEqual({ src: 'src/auth.ts', specifier: './crypto', dst: 'src/crypto.ts' });
    expect(imps).toContainEqual({ src: 'tools/report.py', specifier: '.helpers', dst: 'tools/helpers.py' });
    expect(imps.find((i) => i.specifier === 'node:crypto')?.dst).toBeNull();
  });

  it('finds passages by keyword, identifier part and filename', async () => {
    const hits = await s.search.search(wsId, 'how does login work', 5);
    expect(hits[0]?.relPath).toMatch(/auth\.ts|README\.md/);
    const byPart = await s.search.search(wsId, 'password hashing', 5);
    expect(byPart.some((h) => h.relPath === 'src/crypto.ts')).toBe(true);
    const ctx = await s.search.context(wsId, 'loginUser', 2000);
    expect(ctx.text).toContain('[[src/auth.ts:');
  });

  it('builds a soul map and ghost findings from verified relationships', () => {
    const map = s.graph.soulMap(wsId, ['files']);
    expect(map.edges.some((e) => e.source === 'f:src/auth.ts' && e.target === 'f:src/crypto.ts' && e.verified)).toBe(true);
    const ghosts = s.graph.ghosts(wsId);
    expect(ghosts.find((g) => g.kind === 'unreferenced_file' && g.title === 'src/orphan.ts')?.confidence).toBe('heuristic');
  });

  it('marks dependent memories stale when a cited source changes, and skips unchanged files', async () => {
    const m = s.grimoire.save({ workspaceId: wsId, type: 'semantic', title: 'How login works', content: 'loginUser compares hashes', sources: [{ relPath: 'src/auth.ts', startLine: 4, endLine: 8 }], concepts: [], agentId: 'oracle' });
    expect(m.stale).toBe(false);
    const unchanged = await s.indexer.indexPaths(wsId, ['src/crypto.ts']);
    expect(unchanged.changed).toEqual([]);
    writeFileSync(join(root, 'src/auth.ts'), `${SAMPLE_PROJECT['src/auth.ts']}\nexport const extra = 1;\n`);
    const res = await s.indexer.indexPaths(wsId, ['src/auth.ts']);
    expect(res.changed).toEqual(['src/auth.ts']);
    expect(res.stale).toBe(1);
    expect(s.grimoire.get(m.id).stale).toBe(true);
  });

  it('removes deleted files from the index', async () => {
    rmSync(join(root, 'src/orphan.ts'));
    await s.indexer.indexPaths(wsId, ['src/orphan.ts']);
    expect(s.db.prepare('SELECT 1 FROM files WHERE workspace_id = ? AND rel_path = ?').get(wsId, 'src/orphan.ts')).toBeUndefined();
    const hits = await s.search.search(wsId, 'unusedThing', 5);
    expect(hits.some((h) => h.relPath === 'src/orphan.ts')).toBe(false);
  });
});

describe('document parsers', () => {
  const reg = new ParserRegistry();

  it('extracts DOCX headings and paragraphs', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Entropy</w:t></w:r></w:p><w:p><w:r><w:t>Entropy measures uncertainty.</w:t></w:r></w:p></w:body></w:document>');
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const r = await reg.parse('x.docx', buf, 'docx');
    expect(r.text).toContain('Entropy measures uncertainty.');
    expect(r.chunks.length).toBeGreaterThan(0);
  });

  it('extracts PPTX slides with slide numbers', async () => {
    const zip = new JSZip();
    zip.file('ppt/slides/slide1.xml', '<p:sld xmlns:a="a" xmlns:p="p"><a:p><a:r><a:t>Fourier Series</a:t></a:r></a:p><a:p><a:r><a:t>Periodic functions</a:t></a:r></a:p></p:sld>');
    zip.file('ppt/slides/slide2.xml', '<p:sld xmlns:a="a" xmlns:p="p"><a:p><a:r><a:t>Coefficients</a:t></a:r></a:p></p:sld>');
    const r = await reg.parse('x.pptx', await zip.generateAsync({ type: 'nodebuffer' }), 'pptx');
    expect(r.chunks.map((c) => c.page)).toEqual([1, 2]);
    expect(r.chunks[0]!.title).toContain('Fourier Series');
  });

  it('extracts XLSX cells with shared strings and notes formulas', async () => {
    const zip = new JSZip();
    zip.file('xl/sharedStrings.xml', '<sst><si><t>Name</t></si><si><t>Score</t></si><si><t>Ada</t></si></sst>');
    zip.file('xl/workbook.xml', '<workbook><sheets><sheet name="Grades" sheetId="1"/></sheets></workbook>');
    zip.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><f>40+2</f><v>42</v></c></row></sheetData></worksheet>');
    const r = await reg.parse('x.xlsx', await zip.generateAsync({ type: 'nodebuffer' }), 'xlsx');
    expect(r.text).toContain('Ada\t42');
    expect(r.limitation).toMatch(/formula/);
  });

  it('extracts text from a PDF with page numbers', async () => {
    const pdf = minimalPdf('Laplace transform converts differential equations');
    const r = await reg.parse('x.pdf', pdf, 'pdf');
    expect(r.chunks[0]?.page).toBe(1);
    expect(r.text).toContain('Laplace transform');
  });

  it('reports unsupported formats honestly', async () => {
    const r = await reg.parse('x.xyz', Buffer.from('?'), 'xyz');
    expect(r.limitation).toMatch(/No parser/);
  });

  it('parses notebooks without executing them', async () => {
    const nb = JSON.stringify({ cells: [{ cell_type: 'markdown', source: ['# Title'] }, { cell_type: 'code', source: 'print(1)' }], metadata: { kernelspec: { language: 'python' } } });
    const r = await reg.parse('n.ipynb', Buffer.from(nb), 'ipynb');
    expect(r.chunks).toHaveLength(2);
    expect(r.limitation).toMatch(/never executed/);
  });
});

function minimalPdf(text: string): Buffer {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

export { tempDir };
