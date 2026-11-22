/** Phân tích câu trả lời của AI (chữ thuần, có thể có Markdown nhẹ) thành các khối để hiển thị. */

export type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'h'; text: string };

const SOURCE_LINE = /^\s*\[Nguồn:[^\]]*\]\s*$/i;
export const SOURCE_INLINE = /\s*\[Nguồn:[^\]]*\]/gi;
const BULLET = /^\s*(?:[-*•])\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,4}\s+(.*)$/;
// Câu lệnh SQL thường gặp trong môn Cơ sở dữ liệu (backend trả về chữ thuần, không có ```)
const SQL_START = /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|FROM|WHERE|JOIN|GROUP BY|ORDER BY|VALUES)\b/;

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(line => !SOURCE_LINE.test(line));
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Khối code có rào ```
    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i += 1; // bỏ dòng ``` đóng
      blocks.push({ kind: 'code', lines: code });
      continue;
    }

    // Các dòng SQL liền nhau -> một khối code.
    // Dòng tiếp theo thuộc cùng khối nếu nó là lệnh SQL, hoặc dòng trước chưa kết thúc bằng ';'.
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

