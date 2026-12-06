/**
 * Bộ phân tích cú pháp LaTeX toán học sang cây cú pháp MathML (thuần dữ liệu, không dùng HTML thô).
 * Hỗ trợ phân số, căn bậc n, chỉ số trên/dưới, tổng/tích phân có cận, ma trận, hệ phương trình (cases),
 * ngoặc co giãn (\left...\right), dấu mũ/gạch ngang (\hat, \bar, \vec...), chữ cái Hy Lạp và ký hiệu toán học.
 */

export type MathNode =
  | { type: 'row'; items: MathNode[] }
  | { type: 'num' | 'id' | 'op' | 'text'; value: string; variant?: 'normal' | 'bold' }
  | { type: 'space'; width: string }
  | { type: 'frac'; num: MathNode; den: MathNode; bar?: boolean }
  | { type: 'sqrt'; body: MathNode; index?: MathNode }
  | { type: 'sub'; base: MathNode; sub: MathNode }
  | { type: 'sup'; base: MathNode; sup: MathNode }
  | { type: 'subsup'; base: MathNode; sub: MathNode; sup: MathNode }
  | { type: 'under'; base: MathNode; under: MathNode }
  | { type: 'over'; base: MathNode; over: MathNode }
  | { type: 'underover'; base: MathNode; under: MathNode; over: MathNode }
  | { type: 'fence'; open: string; close: string; body: MathNode }
  | { type: 'table'; rows: MathNode[][]; align?: 'left' | 'center' };

const GREEK_AND_IDENTIFIERS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇', ell: 'ℓ', hbar: 'ℏ',
  emptyset: '∅', varnothing: '∅', aleph: 'ℵ', wp: '℘', Re: 'ℜ', Im: 'ℑ',
  angle: '∠', triangle: '△', degree: '°', circ: '∘',
};

const OPERATORS: Record<string, string> = {
  pm: '±', mp: '∓', times: '×', cdot: '⋅', div: '÷', ast: '∗', star: '⋆',
  oplus: '⊕', ominus: '⊖', otimes: '⊗', odot: '⊙', bullet: '∙',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
  approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
  ll: '≪', gg: '≫', prec: '≺', succ: '≻',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃',
  subseteq: '⊆', supseteq: '⊇', subsetneq: '⊊', supsetneq: '⊋',
  cup: '∪', cap: '∩', setminus: '∖', uplus: '⊎',
  land: '∧', wedge: '∧', lor: '∨', vee: '∨', neg: '¬', lnot: '¬',
  forall: '∀', exists: '∃', nexists: '∄',
  to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', implies: '⟹', Leftarrow: '⇐', impliedby: '⟸',
  Leftrightarrow: '⇔', iff: '⟺', mapsto: '↦', longrightarrow: '⟶',
  uparrow: '↑', downarrow: '↓', nearrow: '↗', searrow: '↘',
  perp: '⊥', parallel: '∥', mid: '∣', nmid: '∤', vert: '|', Vert: '‖',
  dots: '…', ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
  therefore: '∴', because: '∵', colon: ':',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
};

const BIG_OPERATORS: Record<string, { symbol: string; alwaysUnderOver?: boolean }> = {
  sum: { symbol: '∑' },
  prod: { symbol: '∏' },
  coprod: { symbol: '∐' },
  int: { symbol: '∫' },
  iint: { symbol: '∬' },
  iiint: { symbol: '∭' },
  oint: { symbol: '∮' },
  bigcup: { symbol: '⋃' },
  bigcap: { symbol: '⋂' },
  bigoplus: { symbol: '⨁' },
  bigotimes: { symbol: '⨂' },
  bigvee: { symbol: '⋁' },
  bigwedge: { symbol: '⋀' },
  lim: { symbol: 'lim', alwaysUnderOver: true },
  limsup: { symbol: 'lim sup', alwaysUnderOver: true },
  liminf: { symbol: 'lim inf', alwaysUnderOver: true },
  max: { symbol: 'max', alwaysUnderOver: true },
  min: { symbol: 'min', alwaysUnderOver: true },
  sup: { symbol: 'sup', alwaysUnderOver: true },
  inf: { symbol: 'inf', alwaysUnderOver: true },
  argmax: { symbol: 'arg max', alwaysUnderOver: true },
  argmin: { symbol: 'arg min', alwaysUnderOver: true },
};

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp', 'det', 'dim', 'ker', 'hom', 'deg',
  'gcd', 'lcm', 'Pr', 'Var', 'Cov', 'Bias', 'MSE', 'RMSE', 'MAE',
  'softmax', 'sigmoid', 'ReLU', 'rank', 'tr', 'diag', 'mod', 'bmod',
]);

const OVER_ACCENTS: Record<string, string> = {
  hat: '^', widehat: '^',
  bar: '¯', overline: '¯',
  vec: '→', overrightarrow: '→',
  tilde: '~', widetilde: '~',
  dot: '˙', ddot: '¨',
  acute: '´', grave: '`', check: 'ˇ', breve: '˘',
};

const BLACKBOARD_BOLD: Record<string, string> = {
  A: '𝔸', B: '𝔹', C: 'ℂ', D: '𝔻', E: '𝔼', F: '𝔽', G: '𝔾', H: 'ℍ',
  I: '𝕀', J: '𝕁', K: '𝕂', L: '𝕃', M: '𝕄', N: 'ℕ', O: '𝕆', P: 'ℙ',
  Q: 'ℚ', R: 'ℝ', S: '𝕊', T: '𝕋', U: '𝕌', V: '𝕍', W: '𝕎', X: '𝕏',
  Y: '𝕐', Z: 'ℤ',
};

const CALLIGRAPHIC: Record<string, string> = {
  A: '𝒜', B: 'ℬ', C: '𝒞', D: '𝒟', E: 'ℰ', F: 'ℱ', G: '𝒢', H: 'ℋ',
  I: 'ℐ', J: '𝒥', K: '𝒦', L: 'ℒ', M: 'ℳ', N: '𝒩', O: '𝒪', P: '𝒫',
  Q: '𝒬', R: 'ℛ', S: '𝒮', T: '𝒯', U: '𝒰', V: '𝒱', W: '𝒲', X: '𝒳',
  Y: '𝒴', Z: '𝒵',
};

const SPACES: Record<string, string> = {
  ',': '0.17em',
  ':': '0.22em',
  ';': '0.28em',
  ' ': '0.33em',
  quad: '1em',
  qquad: '2em',
  '!': '0em',
};

const ENV_FENCES: Record<string, { open: string; close: string; align?: 'left' | 'center' }> = {
  matrix: { open: '', close: '' },
  pmatrix: { open: '(', close: ')' },
  bmatrix: { open: '[', close: ']' },
  Bmatrix: { open: '{', close: '}' },
  vmatrix: { open: '|', close: '|' },
  Vmatrix: { open: '‖', close: '‖' },
  cases: { open: '{', close: '', align: 'left' },
  aligned: { open: '', close: '', align: 'left' },
  align: { open: '', close: '', align: 'left' },
  'align*': { open: '', close: '', align: 'left' },
  array: { open: '', close: '' },
  gather: { open: '', close: '' },
  'gather*': { open: '', close: '' },
};

function wrapNodes(items: MathNode[]): MathNode {
  if (items.length === 0) return { type: 'row', items: [] };
  if (items.length === 1) return items[0];
  return { type: 'row', items };
}

function nodeToPlainString(node: MathNode): string {
  switch (node.type) {
    case 'num':
    case 'id':
    case 'op':
    case 'text':
      return node.value;
    case 'row':
      return node.items.map(nodeToPlainString).join('');
    default:
      return '';
  }
}

function splitTopLevel(input: string, separator: '\\\\' | '&'): string[] {
  const parts: string[] = [];
  let current = '';
  let braceDepth = 0;
  let envDepth = 0;
  let i = 0;

  while (i < input.length) {
    if (input.startsWith('\\begin{', i)) {
      envDepth += 1;
      current += '\\begin{';
      i += 7;
      continue;
    }
    if (input.startsWith('\\end{', i)) {
      envDepth = Math.max(0, envDepth - 1);
      current += '\\end{';
      i += 5;
      continue;
    }
    const ch = input[i];
    if (ch === '\\') {
      if (separator === '\\\\' && input[i + 1] === '\\' && braceDepth === 0 && envDepth === 0) {
        parts.push(current);
        current = '';
        i += 2;
        // Bỏ qua tham số khoảng cách dòng tùy chọn như \\[4pt]
        if (input[i] === '[') {
          const closeBracket = input.indexOf(']', i + 1);
          if (closeBracket !== -1) i = closeBracket + 1;
        }
        continue;
      }
      current += input.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (separator === '&' && ch === '&' && braceDepth === 0 && envDepth === 0) {
      parts.push(current);
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }

  parts.push(current);
  return parts;
}

class LatexParser {
  private pos = 0;
  private readonly src: string;
  private readonly displayMode: boolean;

  constructor(src: string, displayMode: boolean) {
    this.src = src;
    this.displayMode = displayMode;
  }

  parse(): MathNode {
    return wrapNodes(this.parseSequence());
  }

  private skipWhitespace(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) {
      this.pos += 1;
    }
  }

  private readBalancedBraces(): string {
    this.skipWhitespace();
    if (this.src[this.pos] !== '{') return '';
    this.pos += 1;
    let depth = 1;
    let out = '';
    while (this.pos < this.src.length && depth > 0) {
      const ch = this.src[this.pos];
      if (ch === '\\' && this.pos + 1 < this.src.length) {
        out += this.src.slice(this.pos, this.pos + 2);
        this.pos += 2;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          this.pos += 1;
          break;
        }
      }
      out += ch;
      this.pos += 1;
    }
    return out;
  }

  private readBracketGroup(): string | undefined {
    this.skipWhitespace();
    if (this.src[this.pos] !== '[') return undefined;
    this.pos += 1;
    let depth = 1;
    let out = '';
    while (this.pos < this.src.length && depth > 0) {
      const ch = this.src[this.pos];
      if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) {
          this.pos += 1;
          break;
        }
      }
      out += ch;
      this.pos += 1;
    }
    return out;
  }

  private parseArg(): MathNode {
    this.skipWhitespace();
    if (this.pos >= this.src.length) return { type: 'row', items: [] };
    if (this.src[this.pos] === '{') {
      const inner = this.readBalancedBraces();
      return new LatexParser(inner, this.displayMode).parse();
    }
    return this.parseAtom() || { type: 'row', items: [] };
  }

  private readDelimiter(): string {
    this.skipWhitespace();
    if (this.pos >= this.src.length) return '';
    if (this.src[this.pos] === '.') {
      this.pos += 1;
      return '';
    }
    if (this.src[this.pos] === '\\') {
      this.pos += 1;
      const single = this.src[this.pos];
      if (single === '{' || single === '}' || single === '|') {
        this.pos += 1;
        return single === '|' ? '‖' : single;
      }
      let cmd = '';
      while (this.pos < this.src.length && /[a-zA-Z]/.test(this.src[this.pos])) {
        cmd += this.src[this.pos++];
      }
      return OPERATORS[cmd] || cmd;
    }
    return this.src[this.pos++];
  }

  private parseSequence(stopAtRight = false): MathNode[] {
    const items: MathNode[] = [];
    while (this.pos < this.src.length) {
      this.skipWhitespace();
      if (this.pos >= this.src.length) break;
      if (this.src[this.pos] === '}') break;
      if (stopAtRight && this.src.startsWith('\\right', this.pos) && !/[a-zA-Z]/.test(this.src[this.pos + 6] || '')) {
        break;
      }
      const node = this.parseScriptedAtom();
      if (node) items.push(node);
    }
    return items;
  }

  private parseScriptedAtom(): MathNode | null {
    const baseInfo = this.parseAtomWithMeta();
    if (!baseInfo) return null;
    let { node } = baseInfo;
    const { useUnderOver } = baseInfo;

    let subNode: MathNode | undefined;
    let supNode: MathNode | undefined;

    // Xử lý dấu đạo hàm f'(x), f''(x) và chỉ số _ / ^
    while (this.pos < this.src.length) {
      this.skipWhitespace();
      const ch = this.src[this.pos];
      if (ch === "'") {
        let primes = '';
        while (this.src[this.pos] === "'") {
          primes += '′';
          this.pos += 1;
        }
        const primeOp: MathNode = { type: 'op', value: primes };
        supNode = supNode ? wrapNodes([ primeOp, supNode ]) : primeOp;
        continue;
      }
      if (ch === '_' && !subNode) {
        this.pos += 1;
        subNode = this.parseArg();
        continue;
      }
      if (ch === '^' && !supNode) {
        this.pos += 1;
        supNode = this.parseArg();
        continue;
      }
      break;
    }

    if (subNode && supNode) {
      node = useUnderOver
        ? { type: 'underover', base: node, under: subNode, over: supNode }
        : { type: 'subsup', base: node, sub: subNode, sup: supNode };
    } else if (subNode) {
      node = useUnderOver
        ? { type: 'under', base: node, under: subNode }
        : { type: 'sub', base: node, sub: subNode };
    } else if (supNode) {
      node = useUnderOver
        ? { type: 'over', base: node, over: supNode }
        : { type: 'sup', base: node, sup: supNode };
    }
    return node;
  }

  private parseAtom(): MathNode | null {
    return this.parseAtomWithMeta()?.node || null;
  }

  private parseAtomWithMeta(): { node: MathNode; useUnderOver?: boolean } | null {
    this.skipWhitespace();
    if (this.pos >= this.src.length) return null;

    const ch = this.src[this.pos];
    if (ch === '{') {
      const inner = this.readBalancedBraces();
      return { node: new LatexParser(inner, this.displayMode).parse() };
    }
    if (ch === '}') {
      this.pos += 1;
      return null;
    }
    if (ch === '\\') {
      return this.parseCommand();
    }
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (this.pos < this.src.length && (/[0-9]/.test(this.src[this.pos]) || (this.src[this.pos] === '.' && /[0-9]/.test(this.src[this.pos + 1] || '')))) {
        num += this.src[this.pos++];
      }
      return { node: { type: 'num', value: num } };
    }
    if (/\p{L}/u.test(ch)) {
      this.pos += 1;
      return { node: { type: 'id', value: ch } };
    }
    this.pos += 1;
    const mappedOp = ch === '-' ? '−' : ch === '*' ? '∗' : ch;
    return { node: { type: 'op', value: mappedOp } };
  }

  private parseCommand(): { node: MathNode; useUnderOver?: boolean } {
    this.pos += 1; // bỏ '\'
    if (this.pos >= this.src.length) return { node: { type: 'op', value: '' } };

    const first = this.src[this.pos];
    if (!/[a-zA-Z]/.test(first)) {
      this.pos += 1;
      if (first in SPACES) {
        return { node: { type: 'space', width: SPACES[first] } };
      }
      if (first === '{' || first === '}' || first === '%' || first === '#' || first === '_' || first === '&' || first === '$') {
        return { node: { type: 'op', value: first } };
      }
      if (first === '|') {
        return { node: { type: 'op', value: '‖' } };
      }
      if (first === '\\') {
        return { node: { type: 'space', width: '0.5em' } };
      }
      return { node: { type: 'op', value: first } };
    }

    let cmd = '';
    while (this.pos < this.src.length && /[a-zA-Z]/.test(this.src[this.pos])) {
      cmd += this.src[this.pos++];
    }

    if (cmd === 'begin') {
      return { node: this.parseEnvironment() };
    }

    if (cmd === 'left') {
      const open = this.readDelimiter();
      const bodyItems = this.parseSequence(true);
      let close = '';
      this.skipWhitespace();
      if (this.src.startsWith('\\right', this.pos)) {
        this.pos += 6;
        close = this.readDelimiter();
      }
      return { node: { type: 'fence', open, close, body: wrapNodes(bodyItems) } };
    }

    if (cmd === 'big' || cmd === 'Big' || cmd === 'bigg' || cmd === 'Bigg' || cmd === 'bigl' || cmd === 'bigr' || cmd === 'Bigl' || cmd === 'Bigr') {
      const delim = this.readDelimiter();
      return { node: { type: 'op', value: delim } };
    }

    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
      const num = this.parseArg();
      const den = this.parseArg();
      return { node: { type: 'frac', num, den, bar: true } };
    }

    if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') {
      const top = this.parseArg();
      const bottom = this.parseArg();
      return {
        node: {
          type: 'fence',
          open: '(',
          close: ')',
          body: { type: 'frac', num: top, den: bottom, bar: false },
        },
      };
    }

    if (cmd === 'sqrt') {
      const optIndex = this.readBracketGroup();
      const body = this.parseArg();
      if (optIndex !== undefined && optIndex.trim()) {
        const indexNode = new LatexParser(optIndex, false).parse();
        return { node: { type: 'sqrt', body, index: indexNode } };
      }
      return { node: { type: 'sqrt', body } };
    }

    if (cmd in OVER_ACCENTS) {
      const base = this.parseArg();
      return {
        node: {
          type: 'over',
          base,
          over: { type: 'op', value: OVER_ACCENTS[cmd] },
        },
      };
    }

    if (cmd === 'underline') {
      const base = this.parseArg();
      return { node: { type: 'under', base, under: { type: 'op', value: '_' } } };
    }

    if (cmd === 'overbrace') {
      const base = this.parseArg();
      return { node: { type: 'over', base, over: { type: 'op', value: '⏞' } }, useUnderOver: true };
    }

    if (cmd === 'underbrace') {
      const base = this.parseArg();
      return { node: { type: 'under', base, under: { type: 'op', value: '⏟' } }, useUnderOver: true };
    }

    if (cmd === 'text' || cmd === 'textrm' || cmd === 'textit' || cmd === 'textbf' || cmd === 'mbox' || cmd === 'hbox') {
      const rawText = this.src[this.pos] === '{' ? this.readBalancedBraces() : nodeToPlainString(this.parseArg());
      return {
        node: {
          type: 'text',
          value: rawText,
          variant: cmd === 'textbf' ? 'bold' : undefined,
        },
      };
    }

    if (cmd === 'operatorname') {
      let hasLimits = false;
      if (this.src[this.pos] === '*') {
        hasLimits = true;
        this.pos += 1;
      }
      const name = this.readBalancedBraces();
      return {
        node: { type: 'id', value: name, variant: 'normal' },
        useUnderOver: hasLimits ? this.displayMode : false,
      };
    }

    if (cmd === 'mathbb') {
      const raw = nodeToPlainString(this.parseArg()).trim();
      const converted = [...raw].map(c => BLACKBOARD_BOLD[c] || c).join('');
      const isExpectationOrProb = raw === 'E' || raw === 'P';
      return { node: { type: 'id', value: converted, variant: 'normal' }, useUnderOver: isExpectationOrProb && this.displayMode };
    }

    if (cmd === 'mathcal') {
      const raw = nodeToPlainString(this.parseArg()).trim();
      const converted = [...raw].map(c => CALLIGRAPHIC[c] || c).join('');
      return { node: { type: 'id', value: converted, variant: 'normal' } };
    }

    if (cmd === 'mathrm') {
      const raw = nodeToPlainString(this.parseArg());
      return { node: { type: 'id', value: raw, variant: 'normal' } };
    }

    if (cmd === 'mathbf' || cmd === 'boldsymbol' || cmd === 'bm') {
      const raw = nodeToPlainString(this.parseArg());
      if (raw) return { node: { type: 'id', value: raw, variant: 'bold' } };
      return { node: this.parseArg() };
    }

    if (cmd === 'pmod') {
      const modExpr = this.parseArg();
      return {
        node: {
          type: 'row',
          items: [
            { type: 'space', width: '0.4em' },
            {
              type: 'fence',
              open: '(',
              close: ')',
              body: {
                type: 'row',
                items: [{ type: 'id', value: 'mod', variant: 'normal' }, { type: 'space', width: '0.25em' }, modExpr],
              },
            },
          ],
        },
      };
    }

    if (cmd === 'tag') {
      const tagLabel = this.readBalancedBraces();
      return {
        node: {
          type: 'row',
          items: [{ type: 'space', width: '1em' }, { type: 'text', value: `(${tagLabel})` }],
        },
      };
    }

    if (cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'scriptstyle' || cmd === 'limits' || cmd === 'nolimits' || cmd === 'nonumber') {
      return { node: { type: 'row', items: [] } };
    }

    if (cmd in SPACES) {
      return { node: { type: 'space', width: SPACES[cmd] } };
    }

    if (cmd in BIG_OPERATORS) {
      const info = BIG_OPERATORS[cmd];
      const isWordOp = /^[a-z ]+$/i.test(info.symbol);
      return {
        node: isWordOp ? { type: 'id', value: info.symbol, variant: 'normal' } : { type: 'op', value: info.symbol },
        useUnderOver: info.alwaysUnderOver || this.displayMode,
      };
    }

    if (FUNCTIONS.has(cmd)) {
      return { node: { type: 'id', value: cmd, variant: 'normal' } };
    }

    if (cmd in GREEK_AND_IDENTIFIERS) {
      return { node: { type: 'id', value: GREEK_AND_IDENTIFIERS[cmd] } };
    }

    if (cmd in OPERATORS) {
      return { node: { type: 'op', value: OPERATORS[cmd] } };
    }

    return { node: { type: 'id', value: cmd, variant: 'normal' } };
  }

  private parseEnvironment(): MathNode {
    const envName = this.readBalancedBraces().trim();
    const endMarker = `\\end{${envName}}`;
    let depth = 1;
    const startMarker = `\\begin{${envName}}`;
    let i = this.pos;
    let endIdx = -1;

    while (i < this.src.length) {
      if (this.src.startsWith(startMarker, i)) {
        depth += 1;
        i += startMarker.length;
        continue;
      }
      if (this.src.startsWith(endMarker, i)) {
        depth -= 1;
        if (depth === 0) {
          endIdx = i;
          break;
        }
        i += endMarker.length;
        continue;
      }
      i += 1;
    }

    const rawBody = endIdx === -1 ? this.src.slice(this.pos) : this.src.slice(this.pos, endIdx);
    this.pos = endIdx === -1 ? this.src.length : endIdx + endMarker.length;

    let body = rawBody.trim();
    if (envName === 'array' && body.startsWith('{')) {
      const subParser = new LatexParser(body, this.displayMode);
      subParser.readBalancedBraces();
      body = body.slice(subParser.pos).trim();
    }

    if (envName === 'equation' || envName === 'equation*') {
      return new LatexParser(body, true).parse();
    }

    const rowStrings = splitTopLevel(body, '\\\\')
      .map(r => r.trim())
      .filter(Boolean);
    const parsedRows = rowStrings.map(rowStr =>
      splitTopLevel(rowStr, '&').map(cellStr => new LatexParser(cellStr.trim(), false).parse()),
    );

    const tableNode: MathNode = {
      type: 'table',
      rows: parsedRows.length > 0 ? parsedRows : [[{ type: 'row', items: [] }]],
      align: ENV_FENCES[envName]?.align || 'center',
    };

    const fenceSpec = ENV_FENCES[envName];
    if (fenceSpec && (fenceSpec.open || fenceSpec.close)) {
      return {
        type: 'fence',
        open: fenceSpec.open,
        close: fenceSpec.close,
        body: tableNode,
      };
    }
    return tableNode;
  }
}

export function parseLatexMath(latex: string, displayMode = false): MathNode {
  return new LatexParser(latex.trim(), displayMode).parse();
}

