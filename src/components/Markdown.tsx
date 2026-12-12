import { useMemo } from 'react';

// Lightweight, safe markdown renderer: builds React elements directly,
// never injecting raw HTML (no dangerouslySetInnerHTML).

function renderInline(text: string, keyPrefix: string) {
  const nodes: React.ReactNode[] = [];
  // Order matters: code first, then bold, then italic.
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

interface Block {
  type: 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'code' | 'quote' | 'p' | 'hr';
  lines: string[];
  lang?: string;
}

function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        body.push(lines[i]!);
        i++;
      }
      i++; // closing fence
      blocks.push({ type: 'code', lines: body, lang });
      continue;
    }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ type: 'hr', lines: [] });
      i++;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      blocks.push({
        type: level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3',
        lines: [heading[2]!],
      });
      i++;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', lines: items });
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', lines: items });
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'quote', lines: items });
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    // paragraph: consume consecutive non-empty, non-special lines
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !lines[i]!.trim().startsWith('```') &&
      !/^(#{1,3})\s+/.test(lines[i]!) &&
      !/^\s*[-*+]\s+/.test(lines[i]!) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]!) &&
      !/^\s*>\s?/.test(lines[i]!)
    ) {
      para.push(lines[i]!);
      i++;
    }
    if (para.length) blocks.push({ type: 'p', lines: para });
  }
  return blocks;
}

export function Markdown({ content, className }: { content: string; className?: string }) {
  const blocks = useMemo(() => parseBlocks(content), [content]);

  return (
    <div className={`markdown-body ${className ?? ''}`}>
      {blocks.map((b, idx) => {
        const key = `b${idx}`;
        switch (b.type) {
          case 'h1':
            return <h1 key={key}>{renderInline(b.lines[0]!, key)}</h1>;
          case 'h2':
            return <h2 key={key}>{renderInline(b.lines[0]!, key)}</h2>;
          case 'h3':
            return <h3 key={key}>{renderInline(b.lines[0]!, key)}</h3>;
          case 'hr':
            return <hr key={key} />;
          case 'code':
            return (
              <pre key={key}>
                <code>{b.lines.join('\n')}</code>
              </pre>
            );
          case 'ul':
            return (
              <ul key={key}>
                {b.lines.map((li, j) => (
                  <li key={`${key}-${j}`}>{renderInline(li, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key}>
                {b.lines.map((li, j) => (
                  <li key={`${key}-${j}`}>{renderInline(li, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          case 'quote':
            return <blockquote key={key}>{renderInline(b.lines.join(' '), key)}</blockquote>;
          default:
            return <p key={key}>{renderInline(b.lines.join(' '), key)}</p>;
        }
      })}
    </div>
  );
}
