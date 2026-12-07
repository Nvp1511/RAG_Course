import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAnswer, tokenizeInline } from '../src/lib/answer-format.ts';
import { parseLatexMath } from '../src/lib/latex-math.ts';

test('source lines are hidden because they are shown as citation chips', () => {
  const blocks = parseAnswer('Khóa chính định danh bản ghi.\n\n[Nguồn: Mô hình dữ liệu quan hệ.pdf]');
  assert.deepEqual(blocks, [{ kind: 'p', lines: ['Khóa chính định danh bản ghi.'] }]);
});

test('consecutive SQL statements become one code block', () => {
  const text = [
    'Ví dụ đơn giản:',
    '',
    'CREATE TABLE Students (student_id INT PRIMARY KEY, name VARCHAR(100));',
    'CREATE TABLE Enrollments (id INT PRIMARY KEY, student_id INT REFERENCES Students(student_id), course VARCHAR(50));',
    '',
    'Cột student_id trong Enrollments là khóa ngoại.',
  ].join('\n');
  const blocks = parseAnswer(text);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].kind, 'p');
  assert.equal(blocks[1].kind, 'code');
  assert.equal(blocks[1].kind === 'code' && blocks[1].lines.length, 2);
  assert.equal(blocks[2].kind, 'p');
});

test('a multi-line SQL statement stays together until its semicolon', () => {
  const blocks = parseAnswer('SELECT name\n  FROM Students\n  WHERE id = 1;\nKết quả là tên sinh viên.');
  assert.equal(blocks[0].kind, 'code');
  assert.equal(blocks[0].kind === 'code' && blocks[0].lines.length, 3);
  assert.deepEqual(blocks[1], { kind: 'p', lines: ['Kết quả là tên sinh viên.'] });
});

test('bullet and numbered lists, headings and fenced code', () => {
  const blocks = parseAnswer('## Tóm tắt\n- Ý một\n- Ý hai\n1. Bước một\n2. Bước hai\n```\nprint(1)\n```');
  assert.deepEqual(blocks.map(b => b.kind), ['h', 'ul', 'ol', 'code']);
  assert.deepEqual(blocks[1].kind === 'ul' && blocks[1].items, ['Ý một', 'Ý hai']);
  assert.deepEqual(blocks[3].kind === 'code' && blocks[3].lines, ['print(1)']);
});

test('ordinary sentences starting with an SQL-like word are not code', () => {
  // "Từ" không phải từ khóa SQL; câu thường giữ nguyên là đoạn văn
  const blocks = parseAnswer('Từ khóa chính ta suy ra khóa ngoại.');
  assert.deepEqual(blocks, [{ kind: 'p', lines: ['Từ khóa chính ta suy ra khóa ngoại.'] }]);
});

test('markdown tables preserve alignment and formulas containing pipes inside cells', () => {
  const md = [
    'Bảng tổng hợp các độ đo xác suất:',
    '',
    '| Công thức | Độ phức tạp | Ý nghĩa |',
    '| :--- | :---: | ---: |',
    '| $P(A | B) = \\frac{P(B | A)P(A)}{P(B)}$ | `O(1)` | Xác suất có điều kiện |',
    '| $\\|w\\|_2^2$ | $O(d)$ | Chuẩn L2 bình phương |',
    '',
    'Kết luận ngắn gọn.',
  ].join('\n');

  const blocks = parseAnswer(md);
  assert.deepEqual(blocks.map(b => b.kind), ['p', 'table', 'p']);
  const table = blocks[1];
  assert.equal(table.kind, 'table');
  if (table.kind === 'table') {
    assert.deepEqual(table.headers, ['Công thức', 'Độ phức tạp', 'Ý nghĩa']);
    assert.deepEqual(table.aligns, ['left', 'center', 'right']);
    assert.equal(table.rows.length, 2);
    assert.equal(table.rows[0][0], '$P(A | B) = \\frac{P(B | A)P(A)}{P(B)}$');
    assert.equal(table.rows[0][1], '`O(1)`');
    assert.equal(table.rows[1][0], '$\\|w\\|_2^2$');
  }
});

test('single-line and multi-line block formulas are parsed into math blocks', () => {
  const text = [
    'Hàm mất mát MSE:',
    '$$L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} (y_i - \\hat{y}_i)^2$$',
    'Và dạng ma trận nhiều dòng:',
    '$$',
    'A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}',
    '$$',
  ].join('\n');

  const blocks = parseAnswer(text);
  assert.deepEqual(blocks.map(b => b.kind), ['p', 'math', 'p', 'math']);
  assert.equal(blocks[1].kind === 'math' && blocks[1].latex, 'L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} (y_i - \\hat{y}_i)^2');
  assert.equal(blocks[3].kind === 'math' && blocks[3].latex, 'A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}');
});

test('inline tokenizer parses inline math, bold with math, and ignores plain currency values', () => {
  const mathTokens = tokenizeInline('Với **học suất $\\eta > 0$** và \\(x_i \\in \\mathbb{R}^d\\), cập nhật `w = w - lr`.');
  assert.equal(mathTokens[1].kind, 'strong');
  if (mathTokens[1].kind === 'strong') {
    assert.equal(mathTokens[1].children[1].kind, 'math');
  }
  assert.ok(mathTokens.some(t => t.kind === 'math' && t.latex === 'x_i \\in \\mathbb{R}^d'));
  assert.ok(mathTokens.some(t => t.kind === 'code' && t.value === 'w = w - lr'));

  // Tiền tệ "$10 đến $20" không bị tách nhầm thành công thức toán
  const currencyTokens = tokenizeInline('Chi phí đám mây khoảng $10 đến $20 mỗi tháng.');
  assert.deepEqual(currencyTokens, [{ kind: 'text', value: 'Chi phí đám mây khoảng $10 đến $20 mỗi tháng.' }]);
});

test('latex math parser builds fractions, nth roots, display limits, cases and matrices', () => {
  const sumTree = parseLatexMath('\\sum_{i=1}^{n} \\frac{\\sqrt[3]{x_i}}{2}', true);
  assert.equal(sumTree.type, 'row');
  if (sumTree.type === 'row') {
    assert.equal(sumTree.items[0].type, 'underover');
    assert.equal(sumTree.items[1].type, 'frac');
    if (sumTree.items[1].type === 'frac') {
      assert.equal(sumTree.items[1].num.type, 'sqrt');
      if (sumTree.items[1].num.type === 'sqrt') {
        assert.ok(sumTree.items[1].num.index);
      }
    }
  }

  const casesTree = parseLatexMath('\\begin{cases} x^2 & \\text{nếu } x \\ge 0 \\\\ 0 & \\text{ngược lại} \\end{cases}', true);
  assert.equal(casesTree.type, 'fence');
  if (casesTree.type === 'fence') {
    assert.equal(casesTree.open, '{');
    assert.equal(casesTree.body.type, 'table');
    if (casesTree.body.type === 'table') {
      assert.equal(casesTree.body.rows.length, 2);
      assert.equal(casesTree.body.rows[0].length, 2);
    }
  }
});
