import { dirname, join } from 'node:path';
import TreeSitter from 'web-tree-sitter';
import type { ParsedChunk, ParsedFile, ParsedImport, ParsedSymbol, Parser } from './types';
import { decodeText, windowLines } from './text';

type SyntaxNode = TreeSitter.SyntaxNode;

/** Extension -> tree-sitter grammar name + display language. */
export const CODE_LANGUAGES: Record<string, { grammar: string; language: string }> = {
  ts: { grammar: 'typescript', language: 'typescript' }, mts: { grammar: 'typescript', language: 'typescript' }, cts: { grammar: 'typescript', language: 'typescript' },
  tsx: { grammar: 'tsx', language: 'typescript' },
  js: { grammar: 'javascript', language: 'javascript' }, jsx: { grammar: 'javascript', language: 'javascript' },
  mjs: { grammar: 'javascript', language: 'javascript' }, cjs: { grammar: 'javascript', language: 'javascript' },
  py: { grammar: 'python', language: 'python' }, pyw: { grammar: 'python', language: 'python' },
  java: { grammar: 'java', language: 'java' }, kt: { grammar: 'kotlin', language: 'kotlin' },
  go: { grammar: 'go', language: 'go' }, rs: { grammar: 'rust', language: 'rust' },
  c: { grammar: 'c', language: 'c' }, h: { grammar: 'c', language: 'c' },
  cpp: { grammar: 'cpp', language: 'cpp' }, cc: { grammar: 'cpp', language: 'cpp' }, cxx: { grammar: 'cpp', language: 'cpp' },
  hpp: { grammar: 'cpp', language: 'cpp' }, hh: { grammar: 'cpp', language: 'cpp' }, ino: { grammar: 'cpp', language: 'cpp' },
  cs: { grammar: 'c_sharp', language: 'csharp' }, rb: { grammar: 'ruby', language: 'ruby' }, php: { grammar: 'php', language: 'php' },
  swift: { grammar: 'swift', language: 'swift' }, lua: { grammar: 'lua', language: 'lua' }, scala: { grammar: 'scala', language: 'scala' },
  sh: { grammar: 'bash', language: 'shell' }, bash: { grammar: 'bash', language: 'shell' }, dart: { grammar: 'dart', language: 'dart' },
  zig: { grammar: 'zig', language: 'zig' }, ex: { grammar: 'elixir', language: 'elixir' }, exs: { grammar: 'elixir', language: 'elixir' },
  sol: { grammar: 'solidity', language: 'solidity' }, vue: { grammar: 'vue', language: 'vue' },
};

/** Text formats indexed as windows without a syntax tree. */
export const PLAIN_CODE: Record<string, string> = {
  json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'ini', xml: 'xml',
  html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less', sql: 'sql', ps1: 'powershell', bat: 'bat', cmd: 'bat',
  gradle: 'groovy', cmake: 'cmake', makefile: 'makefile', mk: 'makefile', dockerfile: 'dockerfile', proto: 'protobuf',
  graphql: 'graphql', gql: 'graphql', r: 'r', m: 'objective-c', jl: 'julia', hs: 'haskell', ml: 'ocaml', clj: 'clojure',
  v: 'verilog', sv: 'systemverilog', vhd: 'vhdl', asm: 'asm', s: 'asm', ld: 'linker', properties: 'ini', tex: 'latex',
};

const DEF_TYPES = new Set([
  'function_declaration', 'function_definition', 'function_item', 'method_definition', 'method_declaration', 'method',
  'class_declaration', 'class_definition', 'class_specifier', 'class', 'interface_declaration', 'type_alias_declaration',
  'enum_declaration', 'enum_item', 'struct_item', 'struct_specifier', 'trait_item', 'impl_item', 'mod_item', 'module',
  'constructor_declaration', 'abstract_class_declaration', 'generator_function_declaration', 'object_declaration',
  'protocol_declaration', 'singleton_method', 'decorated_definition', 'namespace_definition', 'type_declaration',
  'function_signature',
]);

const CONTAINER_TYPES = new Set(['class_declaration', 'class_definition', 'class_specifier', 'class', 'impl_item', 'trait_item', 'interface_declaration', 'mod_item', 'module', 'namespace_definition', 'abstract_class_declaration', 'object_declaration']);

let initPromise: Promise<void> | null = null;
const languages = new Map<string, Promise<TreeSitter.Language>>();

function grammarDir(): string {
  return join(dirname(require.resolve('tree-sitter-wasms/package.json')), 'out');
}

async function ensureInit(): Promise<void> {
  if (!initPromise) {
    const wasm = join(dirname(require.resolve('web-tree-sitter/package.json')), 'tree-sitter.wasm');
    initPromise = TreeSitter.init({ locateFile: () => wasm });
  }
  return initPromise;
}

async function loadLanguage(grammar: string): Promise<TreeSitter.Language> {
  await ensureInit();
  let p = languages.get(grammar);
  if (!p) {
    p = TreeSitter.Language.load(join(grammarDir(), `tree-sitter-${grammar}.wasm`));
    languages.set(grammar, p);
  }
  return p;
}

function nodeName(node: SyntaxNode, source: string): string | null {
  const named = node.childForFieldName('name') ?? node.childForFieldName('declarator');
  if (named) {
    // C/C++ declarators nest: function_declarator -> identifier
    let n: SyntaxNode | null = named;
    while (n && !/identifier|name$/.test(n.type) && n.childForFieldName('declarator')) n = n.childForFieldName('declarator');
    const text = (n ?? named).text;
    return text.length > 120 ? text.slice(0, 120) : text.split('(')[0]!.trim();
  }
  if (node.type === 'decorated_definition') {
    const def = node.childForFieldName('definition');
    return def ? nodeName(def, source) : null;
  }
  if (node.type === 'impl_item') {
    const t = node.childForFieldName('type');
    return t ? `impl ${t.text}` : null;
  }
  return null;
}

function kindOf(type: string): string {
  if (/class|struct|object|protocol/.test(type)) return 'class';
  if (/interface|trait/.test(type)) return 'interface';
  if (/enum/.test(type)) return 'enum';
  if (/type_alias|type_declaration/.test(type)) return 'type';
  if (/method|constructor/.test(type)) return 'method';
  if (/impl|mod|module|namespace/.test(type)) return 'module';
  return 'function';
}

function isExported(node: SyntaxNode, language: string, name: string): boolean {
  const p = node.parent;
  if (p && (p.type === 'export_statement' || p.type === 'export_declaration')) return true;
  if (language === 'python') return !name.startsWith('_');
  if (language === 'go') return /^[A-Z]/.test(name);
  if (language === 'rust') return node.text.startsWith('pub');
  if (language === 'java' || language === 'csharp' || language === 'kotlin') return /\bpublic\b/.test(node.text.slice(0, 200));
  return false;
}

function stringValue(node: SyntaxNode | null): string | null {
  if (!node) return null;
  const t = node.text.trim();
  return t.replace(/^['"`<]|['"`>]$/g, '');
}

function collectImports(root: SyntaxNode, language: string): ParsedImport[] {
  const out: ParsedImport[] = [];
  const visit = (n: SyntaxNode) => {
    switch (n.type) {
      case 'import_statement':
      case 'export_statement': {
        if (language === 'python') {
          for (const c of n.namedChildren) if (c.type === 'dotted_name' || c.type === 'aliased_import') out.push({ specifier: (c.childForFieldName('name') ?? c).text, names: [] });
          break;
        }
        const src = n.childForFieldName('source');
        if (src) out.push({ specifier: stringValue(src)!, names: n.namedChildren.filter((c) => c.type === 'import_clause').map((c) => c.text) });
        break;
      }
      case 'import_from_statement': {
        const mod = n.childForFieldName('module_name');
        if (mod) out.push({ specifier: mod.text, names: n.namedChildren.filter((c) => c !== mod).map((c) => c.text).slice(0, 20) });
        break;
      }
      case 'call_expression': {
        const fn = n.childForFieldName('function');
        if (fn && (fn.text === 'require' || fn.type === 'import')) {
          const arg = n.childForFieldName('arguments')?.namedChildren[0];
          if (arg && arg.type === 'string') out.push({ specifier: stringValue(arg)!, names: [] });
        }
        break;
      }
      case 'import_spec': // go
        out.push({ specifier: stringValue(n.childForFieldName('path'))!, names: [] });
        break;
      case 'import_declaration': // java
        if (language === 'java' || language === 'kotlin') out.push({ specifier: n.text.replace(/^import\s+(static\s+)?|;$/g, '').trim(), names: [] });
        break;
      case 'use_declaration': // rust
        out.push({ specifier: n.text.replace(/^(pub\s+)?use\s+|;$/g, '').trim(), names: [] });
        break;
      case 'preproc_include': {
        const p = n.childForFieldName('path');
        if (p) out.push({ specifier: stringValue(p)!, names: [p.type === 'system_lib_string' ? 'system' : 'local'] });
        break;
      }
      default:
        break;
    }
    if (n.childCount > 0 && n.type !== 'string') for (const c of n.namedChildren) visit(c);
  };
  visit(root);
  return out.filter((i) => i.specifier && i.specifier.length < 300);
}

function collectSymbols(root: SyntaxNode, language: string, source: string): ParsedSymbol[] {
  const out: ParsedSymbol[] = [];
  const visit = (n: SyntaxNode, parent: string | null, depth: number) => {
    let nextParent = parent;
    if (DEF_TYPES.has(n.type)) {
      const name = nodeName(n, source);
      if (name) {
        const kind = parent && kindOf(n.type) === 'function' ? 'method' : kindOf(n.type);
        out.push({ name, kind, startLine: n.startPosition.row + 1, endLine: n.endPosition.row + 1, parent, exported: isExported(n, language, name) });
        if (CONTAINER_TYPES.has(n.type)) nextParent = name;
      }
    } else if (n.type === 'variable_declarator' || n.type === 'lexical_declaration') {
      // const foo = () => {} / function expressions
      const decl = n.type === 'variable_declarator' ? n : n.namedChildren.find((c) => c.type === 'variable_declarator');
      const value = decl?.childForFieldName('value');
      const name = decl?.childForFieldName('name')?.text;
      if (decl && name && value && /arrow_function|function_expression|function|class/.test(value.type)) {
        const host = n.type === 'lexical_declaration' ? n : n.parent ?? n;
        out.push({ name, kind: value.type === 'class' ? 'class' : 'function', startLine: host.startPosition.row + 1, endLine: host.endPosition.row + 1, parent, exported: isExported(host, language, name) });
        return;
      }
    }
    if (depth < 6) for (const c of n.namedChildren) visit(c, nextParent, depth + 1);
  };
  visit(root, null, 0);
  return out;
}

/** Chunks by top-level definitions, filling gaps with line windows. Large definitions are windowed. */
function chunkBySymbols(text: string, symbols: ParsedSymbol[]): ParsedChunk[] {
  const lines = text.split('\n');
  const top = symbols.filter((s) => s.parent === null).sort((a, b) => a.startLine - b.startLine);
  const chunks: ParsedChunk[] = [];
  let cursor = 1;
  const gap = (from: number, to: number) => {
    if (to < from) return;
    const body = lines.slice(from - 1, to).join('\n');
    if (body.trim()) chunks.push(...windowLines(body, 60, 4, from));
  };
  for (const s of top) {
    if (s.startLine < cursor) continue;
    gap(cursor, s.startLine - 1);
    const body = lines.slice(s.startLine - 1, s.endLine).join('\n');
    if (s.endLine - s.startLine > 150) {
      chunks.push(...windowLines(body, 80, 6, s.startLine, `${s.kind} ${s.name}`).map((c) => ({ ...c, kind: 'symbol' as const })));
    } else {
      chunks.push({ kind: 'symbol', title: `${s.kind} ${s.name}`, text: body, startLine: s.startLine, endLine: s.endLine, page: null, locator: null });
    }
    cursor = s.endLine + 1;
  }
  gap(cursor, lines.length);
  return chunks;
}

export const codeParser: Parser = {
  id: 'tree-sitter',
  extensions: Object.keys(CODE_LANGUAGES),
  async parse(_abs, buffer, ext) {
    const spec = CODE_LANGUAGES[ext]!;
    const text = decodeText(buffer);
    if (text === null) return { kind: 'code', language: spec.language, chunks: [], symbols: [], imports: [], text: null, limitation: 'File looks binary; not parsed.' };
    try {
      const lang = await loadLanguage(spec.grammar);
      const parser = new TreeSitter();
      parser.setLanguage(lang);
      const tree = parser.parse(text);
      const symbols = collectSymbols(tree.rootNode, spec.language, text);
      const imports = collectImports(tree.rootNode, spec.language);
      const hasErrors = tree.rootNode.hasError;
      tree.delete();
      parser.delete();
      return {
        kind: 'code', language: spec.language, symbols, imports, text, chunks: chunkBySymbols(text, symbols),
        limitation: hasErrors ? 'Syntax tree contains parse errors; some symbols may be missing.' : null,
      };
    } catch (e) {
      return { kind: 'code', language: spec.language, symbols: [], imports: [], text, chunks: windowLines(text), limitation: `Syntax parsing failed (${(e as Error).message}); indexed as plain text.` };
    }
  },
};

export const plainCodeParser: Parser = {
  id: 'plain-code',
  extensions: Object.keys(PLAIN_CODE),
  async parse(_abs, buffer, ext) {
    const text = decodeText(buffer);
    const language = PLAIN_CODE[ext] ?? null;
    if (text === null) return { kind: 'code', language, chunks: [], symbols: [], imports: [], text: null, limitation: 'File looks binary; not parsed.' };
    return { kind: 'code', language, chunks: windowLines(text), symbols: [], imports: [], text, limitation: null };
  },
};
