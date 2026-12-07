/**
 * Phân tích câu trả lời của AI (văn bản, Markdown, bảng biểu, khối SQL/code và công thức LaTeX)
 * thành các khối cấu trúc để hiển thị an toàn qua React.
 */

export type TableAlign = 'left' | 'center' | 'right';

export type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'h'; text: string }
  | { kind: 'math'; latex: string }
  | { kind: 'table'; headers: string[]; aligns: TableAlign[]; rows: string[][] };

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'strong'; children: InlineToken[] }
  | { kind: 'em'; children: InlineToken[] }
  | { kind: 'code'; value: string }
  | { kind: 'math'; latex: string; display?: boolean };

const SOURCE_LINE = /^\s*\[Nguồn:[^\]]*\]\s*$/i;
export const SOURCE_INLINE = /\s*\[Nguồn:[^\]]*\]/gi;
const BULLET = /^\s*(?:[-*•])\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,4}\s+(.*)$/;
// Câu lệnh SQL thường gặp trong môn Cơ sở dữ liệu (kể cả khi thiếu ```)
const SQL_START = /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|FROM|WHERE|JOIN|GROUP BY|ORDER BY|VALUES)\b/;
const SINGLE_LINE_DOLLAR_MATH = /^\s*\$\$(.+?)\$\$\s*$/;
const SINGLE_LINE_BRACKET_MATH = /^\s*\\\[(.+?)\\\]\s*$/;
const STANDALONE_MATH_ENV_START =
  /^\s*\\begin\{(equation\*?|align\*?|aligned|gather\*?|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|matrix|cases)\}/;

/**
 * Tách các ô trên một dòng bảng Markdown theo dấu '|', bỏ qua '|' nằm trong `code`,
 * trong công thức '$...$' / '\(...\)' hoặc được escape '\|'.
 */
export function splitTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('|')) return null;

  const cells: string[] = [];
  let current = '';
  let inCode = false;
  let inDollarMath = false;
  let inParenMath = false;
  let sawPipe = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length) {
      const next = trimmed[i + 1];
      if (!inCode && next === '(') {
        inParenMath = true;
        current += '\\(';
        i += 1;
        continue;
      }
      if (!inCode && next === ')') {
        inParenMath = false;
        current += '\\)';
        i += 1;
        continue;
      }
      if (!inCode && !inDollarMath && !inParenMath && next === '|') {
        current += '|';
        i += 1;
        continue;
      }
      current += trimmed.slice(i, i + 2);
      i += 1;
      continue;
    }

    if (ch === '`' && !inDollarMath && !inParenMath) {
      inCode = !inCode;
      current += ch;
      continue;
    }

    if (ch === '$' && !inCode && !inParenMath) {
      if (trimmed[i + 1] === '$') {
        current += '$$';
        i += 1;
        continue;
      }
      inDollarMath = !inDollarMath;
      current += ch;
      continue;
    }

    if (ch === '|' && !inCode && !inDollarMath && !inParenMath) {
      sawPipe = true;
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  if (!sawPipe) return null;
  cells.push(current.trim());

  // Bỏ phần tử rỗng ở hai đầu khi dòng có dạng "| A | B |"
  if (trimmed.startsWith('|') && cells[0] === '') cells.shift();
  if (trimmed.endsWith('|') && cells.at(-1) === '') cells.pop();

  return cells.length >= 1 ? cells : null;
}

function parseTableAlignRow(line: string): TableAlign[] | null {
  const cells = splitTableRow(line);
  if (!cells || cells.length === 0) return null;
  // Bảng không có '|' bao ngoài thì cần ít nhất 2 cột để không nhầm với dòng gạch ngang thường
  if (!line.trim().startsWith('|') && cells.length < 2) return null;
  if (!cells.every(cell => /^:?-{2,}:?$/.test(cell))) return null;

  return cells.map(cell => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const headers = splitTableRow(lines[index]);
  if (!headers || headers.length === 0) return false;
  const aligns = parseTableAlignRow(lines[index + 1]);
  return aligns !== null && aligns.length === headers.length;
}

function isBlockMathStart(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed.startsWith('$$') ||
    trimmed.startsWith('\\[') ||
    STANDALONE_MATH_ENV_START.test(trimmed)
  );
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(line => !SOURCE_LINE.test(line));
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Khối code có rào ```
    if (trimmed.startsWith('```')) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i += 1; // bỏ dòng ``` đóng
      blocks.push({ kind: 'code', lines: code });
      continue;
    }

    // Công thức khối trên 1 dòng: $$ ... $$ hoặc \[ ... \]
    const singleDollar = line.match(SINGLE_LINE_DOLLAR_MATH);
    if (singleDollar) {
      blocks.push({ kind: 'math', latex: singleDollar[1].trim() });
      i += 1;
      continue;
    }
    const singleBracket = line.match(SINGLE_LINE_BRACKET_MATH);
    if (singleBracket) {
      blocks.push({ kind: 'math', latex: singleBracket[1].trim() });
      i += 1;
      continue;
    }

    // Công thức khối nhiều dòng: $$ ... $$
    if (trimmed.startsWith('$$')) {
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length) {
        const cur = lines[i].trim();
        const endIdx = cur.indexOf('$$');
        if (endIdx !== -1) {
          const beforeEnd = cur.slice(0, endIdx).trim();
          if (beforeEnd) mathLines.push(beforeEnd);
          i += 1;
          break;
        }
        mathLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: 'math', latex: mathLines.join('\n').trim() });
      continue;
    }

    // Công thức khối nhiều dòng: \[ ... \]
    if (trimmed.startsWith('\\[')) {
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length) {
        const cur = lines[i].trim();
        const endIdx = cur.indexOf('\\]');
        if (endIdx !== -1) {
          const beforeEnd = cur.slice(0, endIdx).trim();
          if (beforeEnd) mathLines.push(beforeEnd);
          i += 1;
          break;
        }
        mathLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: 'math', latex: mathLines.join('\n').trim() });
      continue;
    }

    // Môi trường toán độc lập không bọc $$ (\begin{align*}...\end{align*}, \begin{cases}...\end{cases}...)
    const envMatch = trimmed.match(STANDALONE_MATH_ENV_START);
    if (envMatch) {
      const envName = envMatch[1];
      const endToken = `\\end{${envName}}`;
      const mathLines: string[] = [];
      while (i < lines.length) {
        mathLines.push(lines[i]);
        if (lines[i].includes(endToken)) {
          i += 1;
          break;
        }
        i += 1;
      }
      blocks.push({ kind: 'math', latex: mathLines.join('\n').trim() });
      continue;
    }

    // Bảng Markdown: dòng tiêu đề + dòng căn lề | --- | :---: | ---: |
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i])!;
      const aligns = parseTableAlignRow(lines[i + 1])!;
      const colCount = headers.length;
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith('```')) {
        const rawCells = splitTableRow(lines[i]);
        if (!rawCells || parseTableAlignRow(lines[i]) !== null) break;
        const normalized = Array.from({ length: colCount }, (_, colIdx) =>
          colIdx < colCount - 1
            ? rawCells[colIdx] ?? ''
            : rawCells.length > colCount
              ? rawCells.slice(colIdx).join(' | ')
              : rawCells[colIdx] ?? '',
        );
        rows.push(normalized);
        i += 1;
      }
      blocks.push({ kind: 'table', headers, aligns, rows });
      continue;
    }

    // Các dòng SQL liền nhau -> một khối code.
    if (SQL_START.test(line)) {
      const code: string[] = [];
      while (i < lines.length && lines[i].trim()) {
        const previous = code.at(-1);
        const continues = previous !== undefined && !/;\s*$/.test(previous);
        if (!SQL_START.test(lines[i]) && !continues) break;
        code.push(lines[i++]);
      }
      blocks.push({ kind: 'code', lines: code });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ kind: 'h', text: heading[1] });
      i += 1;
      continue;
    }

    const listPattern = BULLET.test(line) ? BULLET : NUMBERED.test(line) ? NUMBERED : null;
    if (listPattern) {
      const items: string[] = [];
      while (i < lines.length && listPattern.test(lines[i])) items.push(lines[i++].match(listPattern)![1]);
      blocks.push({ kind: listPattern === BULLET ? 'ul' : 'ol', items });
      continue;
    }

    // Đoạn văn: gom các dòng liền nhau cho tới dòng trống hoặc khối khác
    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !isBlockMathStart(lines[i]) &&
      !isTableStart(lines, i) &&
      !SQL_START.test(lines[i]) &&
      !BULLET.test(lines[i]) &&
      !NUMBERED.test(lines[i]) &&
      !HEADING.test(lines[i])
    ) {
      paragraph.push(lines[i++]);
    }
    if (paragraph.length) blocks.push({ kind: 'p', lines: paragraph });
  }
  return blocks;
}

function findInlineDollarEnd(input: string, startAfterOpen: number): number {
  const first = input[startAfterOpen];
  if (!first || /\s/.test(first)) return -1;

  for (let j = startAfterOpen; j < input.length; j += 1) {
    if (input[j] === '\\') {
      j += 1;
      continue;
    }
    if (input[j] === '`') return -1;
    if (input[j] === '$' && input[j + 1] !== '$') {
      const prev = input[j - 1];
      if (/\s/.test(prev)) return -1;
      const content = input.slice(startAfterOpen, j);
      const after = input[j + 1] || '';
      const hasMathSyntax = /[\\^_=+\-*/<>()]/.test(content);
      // Tránh nhận nhầm tiền tệ kiểu "$10 đến $20" thành công thức toán
      if (/^[0-9.,]+$/.test(content) && !hasMathSyntax) return -1;
      if (/[0-9]/.test(after) && !hasMathSyntax) return -1;
      return j;
    }
  }
  return -1;
}

/** Tách văn bản trên một dòng thành các phần tử: chữ, **đậm**, *nghiêng*, `mã` và công thức LaTeX ($...$, \(...\)). */
export function tokenizeInline(rawText: string, stripSource = true): InlineToken[] {
  const input = stripSource ? rawText.replace(SOURCE_INLINE, '') : rawText;
  const tokens: InlineToken[] = [];
  let buffer = '';
  let i = 0;

  const flushText = () => {
    if (buffer) {
      tokens.push({ kind: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < input.length) {
    // Ký tự \$ được escape -> chữ '$' thường
    if (input[i] === '\\' && input[i + 1] === '$') {
      buffer += '$';
      i += 2;
      continue;
    }

    // Công thức inline kiểu \( ... \) hoặc \[ ... \] nằm trong dòng
    if (input[i] === '\\' && (input[i + 1] === '(' || input[i + 1] === '[')) {
      const isDisplay = input[i + 1] === '[';
      const closeSeq = isDisplay ? '\\]' : '\\)';
      const endIdx = input.indexOf(closeSeq, i + 2);
      if (endIdx !== -1) {
        const latex = input.slice(i + 2, endIdx).trim();
        if (latex) {
          flushText();
          tokens.push({ kind: 'math', latex, ...(isDisplay ? { display: true } : {}) });
          i = endIdx + 2;
          continue;
        }
      }
    }

    // Mã inline `...` (ưu tiên trước $ và * để không phá biểu thức trong code)
    if (input[i] === '`') {
      const endIdx = input.indexOf('`', i + 1);
      if (endIdx > i + 1) {
        flushText();
        tokens.push({ kind: 'code', value: input.slice(i + 1, endIdx) });
        i = endIdx + 1;
        continue;
      }
    }

    // Công thức $$ ... $$ nằm lẫn trong một dòng
    if (input[i] === '$' && input[i + 1] === '$') {
      const endIdx = input.indexOf('$$', i + 2);
      if (endIdx > i + 2) {
        const latex = input.slice(i + 2, endIdx).trim();
        if (latex) {
          flushText();
          tokens.push({ kind: 'math', latex, display: true });
          i = endIdx + 2;
          continue;
        }
      }
    }

    // Công thức inline $ ... $
    if (input[i] === '$' && input[i + 1] !== '$') {
      const prevChar = i > 0 ? input[i - 1] : '';
      if (!/[0-9]/.test(prevChar)) {
        const endIdx = findInlineDollarEnd(input, i + 1);
        if (endIdx !== -1) {
          flushText();
          tokens.push({ kind: 'math', latex: input.slice(i + 1, endIdx) });
          i = endIdx + 1;
          continue;
        }
      }
    }

    // Chữ **đậm** (hỗ trợ cả công thức toán bên trong **...**)
    if (input[i] === '*' && input[i + 1] === '*') {
      const endIdx = input.indexOf('**', i + 2);
      if (endIdx > i + 2) {
        flushText();
        tokens.push({
          kind: 'strong',
          children: tokenizeInline(input.slice(i + 2, endIdx), false),
        });
        i = endIdx + 2;
        continue;
      }
    }

    // Chữ *nghiêng*
    if (input[i] === '*' && input[i + 1] !== '*' && !/\s/.test(input[i + 1] || '')) {
      let endIdx = -1;
      for (let j = i + 1; j < input.length; j += 1) {
        if (input[j] === '$') {
          const mathEnd = findInlineDollarEnd(input, j + 1);
          if (mathEnd !== -1) {
            j = mathEnd;
            continue;
          }
        }
        if (input[j] === '*' && input[j - 1] !== '*' && input[j + 1] !== '*' && !/\s/.test(input[j - 1] || '')) {
          endIdx = j;
          break;
        }
      }
      if (endIdx > i + 1) {
        flushText();
        tokens.push({
          kind: 'em',
          children: tokenizeInline(input.slice(i + 1, endIdx), false),
        });
        i = endIdx + 1;
        continue;
      }
    }

    buffer += input[i];
    i += 1;
  }

  flushText();
  return tokens;
}
