export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; startLine: number; endLine: number }
  | { type: 'checklist'; items: Array<{ lineIndex: number; checked: boolean; text: string }>; startLine: number; endLine: number }
  | { type: 'list'; ordered: boolean; items: string[]; startLine: number; endLine: number }
  | { type: 'code'; language: string; code: string; startLine: number; endLine: number }
  | { type: 'math'; expr: string; startLine: number; endLine: number }
  | { type: 'callout'; variant: 'info' | 'warning' | 'tip'; title: string; body: string; startLine: number; endLine: number }
  | { type: 'blockquote'; text: string; startLine: number; endLine: number }
  | { type: 'table'; headers: string[]; rows: string[][]; startLine: number; endLine: number }
  | { type: 'hr'; startLine: number; endLine: number }
  | { type: 'paragraph'; text: string; startLine: number; endLine: number };

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function escapeTableCell(cell: string): string {
  return cell.replace(/\|/g, '\\|');
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

export function serializeTableToMarkdown(
  headers: string[],
  rows: string[][],
): string {
  const colCount = Math.max(1, headers.length);
  const normHeaders = Array.from({ length: colCount }, (_, i) =>
    escapeTableCell(headers[i] || `Col ${i + 1}`),
  );
  const headerLine = `| ${normHeaders.join(' | ')} |`;
  const sepLine = `| ${normHeaders.map(() => '---').join(' | ')} |`;
  const rowLines = rows.map(
    (r) =>
      `| ${Array.from({ length: colCount }, (_, i) => escapeTableCell(r[i] ?? '')).join(' | ')} |`,
  );
  return [headerLine, sepLine, ...rowLines].join('\n');
}

export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const codeOpen = line.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (codeOpen) {
      const startLine = i;
      const language = codeOpen[1] || 'text';
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      const endLine = i < lines.length ? i : i - 1;
      if (i < lines.length) i += 1;
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
        startLine,
        endLine,
      });
      continue;
    }

    // Display math $$...$$
    if (line.trim().startsWith('$$')) {
      const startLine = i;
      if (line.trim().endsWith('$$') && line.trim().length > 4) {
        blocks.push({
          type: 'math',
          expr: line.trim().slice(2, -2).trim(),
          startLine,
          endLine: i,
        });
        i += 1;
        continue;
      }
      i += 1;
      const mathLines: string[] = [];
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i += 1;
      }
      const endLine = i < lines.length ? i : i - 1;
      if (i < lines.length) i += 1;
      blocks.push({
        type: 'math',
        expr: mathLines.join('\n').trim(),
        startLine,
        endLine,
      });
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ type: 'hr', startLine: i, endLine: i });
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2],
        startLine: i,
        endLine: i,
      });
      i += 1;
      continue;
    }

    // Markdown table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const startLine = i;
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push({
        type: 'table',
        headers,
        rows,
        startLine,
        endLine: i - 1,
      });
      continue;
    }

    // Callouts or Blockquotes
    if (line.trimStart().startsWith('>')) {
      const startLine = i;
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const calloutMatch = quoteLines[0]?.match(
        /^\[!(info|warning|tip)\]\s*(.*)$/i,
      );
      if (calloutMatch) {
        const variant = calloutMatch[1].toLowerCase() as
          | 'info'
          | 'warning'
          | 'tip';
        const title =
          calloutMatch[2].trim() ||
          variant.charAt(0).toUpperCase() + variant.slice(1);
        blocks.push({
          type: 'callout',
          variant,
          title,
          body: quoteLines.slice(1).join('\n').trim(),
          startLine,
          endLine: i - 1,
        });
      } else {
        blocks.push({
          type: 'blockquote',
          text: quoteLines.join('\n'),
          startLine,
          endLine: i - 1,
        });
      }
      continue;
    }

    // Checklist items
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const startLine = i;
      const items: Array<{ lineIndex: number; checked: boolean; text: string }> =
        [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (!m) break;
        items.push({
          lineIndex: i,
          checked: m[1].toLowerCase() === 'x',
          text: m[2],
        });
        i += 1;
      }
      blocks.push({
        type: 'checklist',
        items,
        startLine,
        endLine: i - 1,
      });
      continue;
    }

    // Bullet or numbered list
    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
      const startLine = i;
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length) {
        const m = ordered
          ? lines[i].match(/^\s*\d+\.\s+(.*)$/)
          : lines[i].match(/^\s*[-*+]\s+(.*)$/);
        if (!m || /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({
        type: 'list',
        ordered,
        items,
        startLine,
        endLine: i - 1,
      });
      continue;
    }

    // Paragraph
    const startLine = i;
    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s+|```|\$\$|>|\s*[-*+]\s+|\s*\d+\.\s+|\s*(?:---|\*\*\*|___)\s*$)/.test(
        lines[i],
      ) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      text: paraLines.join('\n'),
      startLine,
      endLine: i - 1,
    });
  }

  return blocks;
}

export function replaceLinesRange(
  content: string,
  startLine: number,
  endLine: number,
  replacement: string,
): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const repLines = replacement.replace(/\r\n/g, '\n').split('\n');
  lines.splice(startLine, endLine - startLine + 1, ...repLines);
  return lines.join('\n');
}
