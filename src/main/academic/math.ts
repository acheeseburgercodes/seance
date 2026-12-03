import { all, create } from 'mathjs';

/**
 * Restricted mathematical engine. Follows mathjs security guidance: functions that can alter the
 * engine, define code or reach the parser are disabled, so evaluated expressions cannot execute code.
 */
const math = create(all!, { number: 'number', precision: 64 });
const evaluate = math.evaluate.bind(math);
const simplify = math.simplify.bind(math);
const derivative = math.derivative.bind(math);
const parse = math.parse.bind(math);

const blocked = (name: string) => () => { throw new Error(`Function ${name} is disabled`); };
math.import(
  {
    import: blocked('import'), createUnit: blocked('createUnit'), evaluate: blocked('evaluate'), parse: blocked('parse'),
    simplify: blocked('simplify'), derivative: blocked('derivative'), resolve: blocked('resolve'), reviver: blocked('reviver'),
    compile: blocked('compile'), parser: blocked('parser'),
  },
  { override: true },
);

export interface MathResult { ok: boolean; result: string; latex: string | null; error: string | null }

export function evaluateMath(expression: string): MathResult {
  const expr = expression.trim();
  if (expr.length > 2000) return { ok: false, result: '', latex: null, error: 'Expression too long' };
  try {
    // derivative(f, x) and simplify(f) are offered through explicit syntax handled here, not through the parser.
    const d = /^derivative\((.+),\s*([a-zA-Z]\w*)\)$/.exec(expr);
    if (d) {
      const node = derivative(d[1]!, d[2]!);
      return { ok: true, result: node.toString(), latex: node.toTex(), error: null };
    }
    const s = /^simplify\((.+)\)$/.exec(expr);
    if (s) {
      const node = simplify(s[1]!);
      return { ok: true, result: node.toString(), latex: node.toTex(), error: null };
    }
    const value = evaluate(expr, {});
    const result = math.format(value, { precision: 12 });
    let latex: string | null = null;
    try { latex = `${parse(expr).toTex()} = ${result}`; } catch { /* latex optional */ }
    return { ok: true, result, latex, error: null };
  } catch (e) {
    return { ok: false, result: '', latex: null, error: (e as Error).message };
  }
}
