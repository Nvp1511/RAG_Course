import { createElement, Fragment, type CSSProperties, type ReactNode } from 'react';
import { parseAnswer, tokenizeInline, type InlineToken } from '../../lib/answer-format';
import { parseLatexMath, type MathNode } from '../../lib/latex-math';

/**
 * Trình bày câu trả lời của AI cho dễ đọc: đoạn văn, danh sách, bảng biểu, công thức toán (MathML),
 * khối code, **đậm**, *nghiêng*, `mã`.
 * Dựng hoàn toàn bằng phần tử React/MathML chuẩn (không dùng dangerouslySetInnerHTML) để an toàn tuyệt đối.
 * Dòng "[Nguồn: ...]" bị ẩn vì nguồn đã hiện thành ô trích dẫn bên dưới.
 */

interface MathElementProps {
  key?: number;
  className?: string;
  style?: CSSProperties;
  display?: 'block' | 'inline';
  mathvariant?: 'normal' | 'bold';
  width?: string;
  linethickness?: string;
  stretchy?: 'true' | 'false';
  'aria-label'?: string;
}

function m(tag: string, props: MathElementProps | null, ...children: ReactNode[]): ReactNode {
  return createElement(tag, props, ...children);
}

function renderMathNode(node: MathNode, key?: number): ReactNode {
  switch (node.type) {
    case 'row':
      return m('mrow', { key }, ...node.items.map((child, idx) => renderMathNode(child, idx)));
    case 'num':
      return m('mn', { key }, node.value);
    case 'id':
      return m('mi', { key, ...(node.variant ? { mathvariant: node.variant } : {}) }, node.value);
    case 'op':
      return m('mo', { key }, node.value);
    case 'text':
      return m(
        'mtext',
        { key, ...(node.variant === 'bold' ? { style: { fontWeight: 600 } } : {}) },
        node.value,
      );
    case 'space':
      return m('mspace', { key, width: node.width });
    case 'frac':
      return m(
        'mfrac',
        { key, ...(node.bar === false ? { linethickness: '0' } : {}) },
        renderMathNode(node.num),
        renderMathNode(node.den),
      );
    case 'sqrt':
      return node.index
        ? m('mroot', { key }, renderMathNode(node.body), renderMathNode(node.index))
        : m('msqrt', { key }, renderMathNode(node.body));
    case 'sub':
      return m('msub', { key }, renderMathNode(node.base), renderMathNode(node.sub));
    case 'sup':
      return m('msup', { key }, renderMathNode(node.base), renderMathNode(node.sup));
    case 'subsup':
      return m(
        'msubsup',
        { key },
        renderMathNode(node.base),
        renderMathNode(node.sub),
        renderMathNode(node.sup),
      );
    case 'under':
      return m('munder', { key }, renderMathNode(node.base), renderMathNode(node.under));
    case 'over':
      return m('mover', { key }, renderMathNode(node.base), renderMathNode(node.over));
    case 'underover':
      return m(
        'munderover',
        { key },
        renderMathNode(node.base),
        renderMathNode(node.under),
        renderMathNode(node.over),
      );
    case 'fence':
      return m(
        'mrow',
        { key },
        node.open ? m('mo', { stretchy: 'true' }, node.open) : null,
        renderMathNode(node.body),
        node.close ? m('mo', { stretchy: 'true' }, node.close) : null,
      );
    case 'table':
      return m(
        'mtable',
        { key, ...(node.align === 'left' ? { className: 'math-align-left' } : {}) },
        ...node.rows.map((row, rIdx) =>
          m('mtr', { key: rIdx }, ...row.map((cell, cIdx) => m('mtd', { key: cIdx }, renderMathNode(cell)))),
        ),
      );
  }
}

function MathFormula({ latex, display = false }: { latex: string; display?: boolean }) {
  const tree = parseLatexMath(latex, display);
  const mathElement = m(
    'math',
    {
      display: display ? 'block' : 'inline',
      className: display ? 'answer-math' : 'answer-math-inline',
      'aria-label': latex,
    },
    renderMathNode(tree),
  );
  return display ? <div className="answer-math-block">{mathElement}</div> : <>{mathElement}</>;
}

function renderInlineTokens(tokens: InlineToken[]): ReactNode[] {
  return tokens.map((token, index) => {
    switch (token.kind) {
      case 'strong':
        return <strong key={index}>{renderInlineTokens(token.children)}</strong>;
      case 'em':
        return <em key={index}>{renderInlineTokens(token.children)}</em>;
      case 'code':
        return <code key={index}>{token.value}</code>;
      case 'math':
        return <MathFormula key={index} latex={token.latex} display={token.display} />;
      default:
        return <Fragment key={index}>{token.value}</Fragment>;
    }
  });
}

function inline(text: string): ReactNode[] {
  return renderInlineTokens(tokenizeInline(text));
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
          case 'math':
            return <MathFormula key={index} latex={block.latex} display />;
          case 'table':
            return (
              <div key={index} className="answer-table-wrap">
                <table className="answer-table">
                  <thead>
                    <tr>
                      {block.headers.map((header, colIdx) => (
                        <th key={colIdx} style={{ textAlign: block.aligns[colIdx] || 'left' }}>
                          {inline(header)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {row.map((cell, colIdx) => (
                          <td key={colIdx} style={{ textAlign: block.aligns[colIdx] || 'left' }}>
                            {inline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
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
