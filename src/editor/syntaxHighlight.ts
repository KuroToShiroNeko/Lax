export interface HighlightToken {
  type: 'plain' | 'keyword' | 'string' | 'comment' | 'number';
  value: string;
}

const KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'switch',
  'case',
  'break',
  'import',
  'export',
  'from',
  'default',
  'type',
  'interface',
  'class',
  'extends',
  'new',
  'async',
  'await',
  'try',
  'catch',
  'throw',
  'def',
  'in',
  'not',
  'and',
  'or',
  'true',
  'false',
  'null',
  'undefined',
  'SELECT',
  'FROM',
  'WHERE',
  'INSERT',
  'UPDATE',
  'DELETE',
]);

export function tokenizeCodeLine(line: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  const regex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: line.slice(lastIndex, match.index) });
    }
    const word = match[0];
    if (word.startsWith('//') || word.startsWith('#')) {
      tokens.push({ type: 'comment', value: word });
    } else if (
      word.startsWith('"') ||
      word.startsWith("'") ||
      word.startsWith('`')
    ) {
      tokens.push({ type: 'string', value: word });
    } else if (/^\d/.test(word)) {
      tokens.push({ type: 'number', value: word });
    } else if (KEYWORDS.has(word)) {
      tokens.push({ type: 'keyword', value: word });
    } else {
      tokens.push({ type: 'plain', value: word });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIndex) });
  }
  return tokens;
}

export const SUPPORTED_CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'json',
  'bash',
  'sql',
  'css',
  'html',
  'markdown',
  'text',
];
