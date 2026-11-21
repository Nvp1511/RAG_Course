import { Fragment, type ReactNode } from 'react';
import { parseAnswer, SOURCE_INLINE } from '../../lib/answer-format';

/**
 * Trình bày câu trả lời của AI cho dễ đọc: đoạn văn, danh sách, khối code, **đậm**, `mã`.
 * Dựng bằng phần tử React (không dùng HTML thô) nên nội dung trả về không thể chèn mã.
 * Dòng "[Nguồn: ...]" bị ẩn vì nguồn đã hiện thành ô trích dẫn bên dưới.
 */

/** **đậm** và `mã` trong một dòng */
function inline(text: string): ReactNode[] {
  const parts = text.replace(SOURCE_INLINE, '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function AnswerContent({ text }: { text: string }) {
  const blocks = parseAnswer(text);
  return (
    <div className="answer">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'h':
            return <p key={index} className="answer-heading">{inline(block.text)}</p>;
          case 'ul':
            return <ul key={index}>{block.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
          case 'ol':
            return <ol key={index}>{block.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ol>;
          case 'code':
            return <pre key={index} className="answer-code"><code>{block.lines.join('\n')}</code></pre>;
          default:
            return (
              <p key={index}>
                {block.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {inline(line)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
