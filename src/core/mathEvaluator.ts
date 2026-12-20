// CSP-safe recursive-descent mathematical expression evaluator (replaces new Function / eval)

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  sin: (x) => Math.sin((x * Math.PI) / 180), // degree-friendly default for students
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
  sinrad: (x) => Math.sin(x),
  cosrad: (x) => Math.cos(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.trim();
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error('Invalid number');
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error('Invalid number');
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '×') {
      tokens.push({ type: 'op', value: '*' });
      i++;
      continue;
    }
    if (ch === '÷') {
      tokens.push({ type: 'op', value: '/' });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}"`);
  }
  return tokens;
}

export function evaluateSafeMathExpression(expr: string): { ok: boolean; value?: number; formatted: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: false, formatted: '—' };
  if (trimmed.length > 200) return { ok: false, formatted: 'Too long' };

  try {
    const tokens = tokenize(trimmed);
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseExpr = (): number => parseAddSub();

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parsePower();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*\/%]$/)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parsePower();
        if (op === '*') left *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Division by zero');
          left /= right;
        } else {
          if (right === 0) throw new Error('Modulo by zero');
          left %= right;
        }
      }
      return left;
    };

    const parsePower = (): number => {
      const base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
        consume();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    };

    const parseUnary = (): number => {
      if (peek()?.type === 'op' && ((peek() as { type: 'op'; value: string }).value === '+' || (peek() as { type: 'op'; value: string }).value === '-')) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end');
      if (tok.type === 'number') {
        consume();
        return tok.value;
      }
      if (tok.type === 'lparen') {
        consume();
        const inner = parseExpr();
        if (peek()?.type !== 'rparen') throw new Error('Unclosed parenthesis');
        consume();
        return inner;
      }
      if (tok.type === 'ident') {
        consume();
        if (peek()?.type === 'lparen') {
          const fn = FUNCTIONS[tok.value];
          if (!fn) throw new Error(`Unknown function ${tok.value}`);
          consume();
          const args: number[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseExpr());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseExpr());
            }
          }
          if (peek()?.type !== 'rparen') throw new Error('Unclosed function call');
          consume();
          if (args.length === 0) throw new Error('Missing argument');
          return fn(...args);
        }
        if (tok.value in CONSTANTS) {
          return CONSTANTS[tok.value];
        }
        throw new Error(`Unknown identifier ${tok.value}`);
      }
      throw new Error('Unexpected token');
    };

    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) {
      return { ok: false, formatted: 'Invalid' };
    }
    const rounded = Number(result.toFixed(6));
    return { ok: true, value: rounded, formatted: String(rounded) };
  } catch {
    return { ok: false, formatted: 'Invalid' };
  }
}
