import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAnswer } from '../src/lib/answer-format.ts';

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
