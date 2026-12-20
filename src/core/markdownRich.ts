// Pure CSP-safe code syntax highlighter + lightweight LaTeX math formatter (zero eval, HTML-escaped)

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const KEYWORDS_BY_LANG = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case',
  'break', 'continue', 'import', 'export', 'from', 'default', 'async', 'await', 'try', 'catch',
  'throw', 'new', 'class', 'interface', 'type', 'extends', 'implements', 'def', 'elif', 'lambda',
  'with', 'as', 'pass', 'yield', 'in', 'not', 'and', 'or', 'is', 'SELECT', 'FROM', 'WHERE',
  'JOIN', 'LEFT', 'INNER', 'GROUP', 'BY', 'ORDER', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
  'CREATE', 'TABLE', 'int', 'void', 'public', 'private', 'static', 'struct', 'true', 'false', 'null',
  'None', 'True', 'False', 'undefined',
]);

export function highlightCodeToHtml(code: string, _lang = 'text'): string {
  const tokens = code.split(/(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g);
  return tokens
    .map((tok) => {
      if (!tok) return '';
      const esc = escapeHtml(tok);
      if (tok.startsWith('//') || tok.startsWith('/*') || (tok.startsWith('#') && !tok.startsWith('#include'))) {
        return `<span class="na-tok-comment">${esc}</span>`;
      }
      if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
        return `<span class="na-tok-string">${esc}</span>`;
      }
      if (/^\d+(\.\d+)?$/.test(tok)) {
        return `<span class="na-tok-number">${esc}</span>`;
      }
      if (KEYWORDS_BY_LANG.has(tok) || KEYWORDS_BY_LANG.has(tok.toUpperCase())) {
        return `<span class="na-tok-keyword">${esc}</span>`;
      }
      return esc;
    })
    .join('');
}

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\alpha/g, 'α'],
  [/\\beta/g, 'β'],
  [/\\gamma/g, 'γ'],
  [/\\delta/g, 'δ'],
  [/\\Delta/g, 'Δ'],
  [/\\theta/g, 'θ'],
  [/\\lambda/g, 'λ'],
  [/\\mu/g, 'μ'],
  [/\\pi/g, 'π'],
  [/\\sigma/g, 'σ'],
  [/\\Sigma/g, 'Σ'],
  [/\\sum/g, '∑'],
  [/\\int/g, '∫'],
  [/\\infty/g, '∞'],
  [/\\leq/g, '≤'],
  [/\\geq/g, '≥'],
  [/\\neq/g, '≠'],
  [/\\approx/g, '≈'],
  [/\\times/g, '×'],
  [/\\cdot/g, '·'],
  [/\\pm/g, '±'],
  [/\\rightarrow|\\to/g, '→'],
  [/\\leftarrow/g, '←'],
  [/\\Rightarrow/g, '⇒'],
  [/\\in/g, '∈'],
  [/\\subset/g, '⊂'],
  [/\\cup/g, '∪'],
  [/\\cap/g, '∩'],
  [/\\forall/g, '∀'],
  [/\\exists/g, '∃'],
];

export function renderLatexFragmentToSafeHtml(latex: string): string {
  let out = escapeHtml(latex.trim());
  for (const [re, sym] of LATEX_SYMBOLS) {
    out = out.replace(re, sym);
  }
  out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '<span class="na-math-frac"><span>$1</span><span class="na-math-den">$2</span></span>');
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  out = out.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
  out = out.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');
  out = out.replace(/\^([A-Za-z0-9])/g, '<sup>$1</sup>');
  out = out.replace(/_([A-Za-z0-9])/g, '<sub>$1</sub>');
  out = out.replace(/\\text\{([^{}]+)\}/g, '<span class="na-math-text">$1</span>');
  return out;
}

export function injectMathHtmlMarkers(markdownChunk: string): {
  processed: string;
  mathBlocks: Map<string, { html: string; display: boolean }>;
} {
  const mathBlocks = new Map<string, { html: string; display: boolean }>();
  let idx = 0;

  // Replace display equations $$...$$ first
  let processed = markdownChunk.replace(/\$\$([\s\S]+?)\$\$/g, (_full, expr) => {
    const token = `NAMATHBLOCK${idx++}TOKEN`;
    mathBlocks.set(token, { html: renderLatexFragmentToSafeHtml(expr), display: true });
    return `\n\n${token}\n\n`;
  });

  // Replace inline equations $...$ (avoid matching currency like $50 or spaced $ a)
  processed = processed.replace(/\$([^\s$\n][^$\n]{0,160}?)\$/g, (_full, expr) => {
    if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return `$${expr}$`; // preserve pure dollar amounts
    const token = `NAMATHINLINE${idx++}TOKEN`;
    mathBlocks.set(token, { html: renderLatexFragmentToSafeHtml(expr), display: false });
    return token;
  });

  return { processed, mathBlocks };
}
