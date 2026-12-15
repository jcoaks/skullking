import type { ReactNode } from 'react';

/** Inline: **bold**, `code`, [text](url) shown as text. */
export function inline(text: string, key: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    const token = match[0];
    const k = `${key}-${i++}`;
    if (token.startsWith('**')) parts.push(<strong key={k}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('`')) parts.push(<code key={k}>{token.slice(1, -1)}</code>);
    else parts.push(token.slice(1, token.indexOf(']')));
    last = start + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** Tiny renderer for the manual: headings, paragraphs, lists, tables, code blocks and a <sub> note. */
/** A fenced block with a language (```cartas) can be drawn by the caller instead of shown as text. */
export type BlockRenderer = (lines: string[], key: string) => ReactNode;

export function renderMarkdown(
  source: string,
  blocks: Record<string, BlockRenderer> = {},
): ReactNode[] {
  const lines = source.split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    const key = `b${i}`;
    if (!line.trim()) {
      i++;
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push(<hr key={key} />);
      i++;
    } else if (line.trim().startsWith('```')) {
      // Fenced block: one line per line, as written (the quick reference).
      const lang = line.trim().slice(3).trim();
      const block: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] as string).trim().startsWith('```')) {
        block.push(lines[i] as string);
        i++;
      }
      i++; // closing fence
      const custom = blocks[lang];
      if (custom) {
        out.push(custom(block, key));
        continue;
      }
      out.push(
        <pre className="bloque" key={key}>
          {block.join('\n')}
        </pre>,
      );
    } else if (/^<sub>.*<\/sub>$/.test(line.trim())) {
      // A whole-line <sub> note (GitHub shows it small): plain small text, never raw HTML.
      out.push(
        <p className="nota" key={key}>
          <small>{inline(line.trim().slice(5, -6), key)}</small>
        </p>,
      );
      i++;
    } else if (/^#{1,3} /.test(line)) {
      const level = line.indexOf(' ');
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3';
      out.push(<Tag key={key}>{inline(line.slice(level + 1), key)}</Tag>);
      i++;
    } else if (line.trim().startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] as string).trim().startsWith('|')) {
        const row = lines[i] as string;
        if (!/^\|[\s:|-]+\|?$/.test(row.trim())) rows.push(cells(row));
        i++;
      }
      const [head = [], ...body] = rows;
      out.push(
        <div className="tabla" key={key}>
          <table>
            <thead>
              <tr>
                {head.map((c, n) => (
                  <th key={`${key}-h${n}`}>{inline(c, `${key}-h${n}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={`${key}-r${r}`}>
                  {row.map((c, n) => (
                    <td key={`${key}-r${r}c${n}`}>{inline(c, `${key}-r${r}c${n}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^(\d+\.|-|\*) /.test(line.trim())) {
      const ordered = /^\d+\./.test(line.trim());
      const items: string[] = [];
      while (i < lines.length && /^(\d+\.|-|\*) /.test((lines[i] as string).trim())) {
        items.push((lines[i] as string).trim().replace(/^(\d+\.|-|\*) /, ''));
        i++;
      }
      const Tag = ordered ? 'ol' : 'ul';
      out.push(
        <Tag key={key}>
          {items.map((item, n) => (
            <li key={`${key}-${n}`}>{inline(item, `${key}-${n}`)}</li>
          ))}
        </Tag>,
      );
    } else {
      const para: string[] = [];
      while (
        i < lines.length &&
        (lines[i] as string).trim() &&
        !/^(#{1,3} |\||(\d+\.|-|\*) |```|<sub>|-{3,}$)/.test((lines[i] as string).trim())
      ) {
        para.push((lines[i] as string).trim());
        i++;
      }
      out.push(<p key={key}>{inline(para.join(' '), key)}</p>);
    }
  }
  return out;
}
