import { tokenizeSql } from '../lib/sqlTokens';

const TOKEN_CLASS = {
  keyword: 'font-semibold text-sky-800',
  string: 'text-amber-800',
  number: 'text-emerald-700',
  param: 'text-violet-700',
  comment: 'italic text-text-muted',
} as const;

interface Props {
  sql: string;
  /** Compact table view: one flowing line, at most 3 lines shown. Otherwise the text is shown as is. */
  clamp?: boolean;
}

export function SqlText({ sql, clamp = false }: Props) {
  // Tokenize before collapsing whitespace so `--` line comments still terminate at their original newline.
  const tokens = tokenizeSql(clamp ? sql.trim() : sql);
  return (
    <code
      className={`font-mono text-xs leading-normal ${clamp ? 'line-clamp-3 wrap-anywhere' : 'whitespace-pre-wrap'}`}
    >
      {tokens.map((token, index) => {
        const text = clamp ? token.text.replace(/\s+/g, ' ') : token.text;
        return token.kind === 'text' ? text : (
          <span key={index} className={TOKEN_CLASS[token.kind]}>
            {text}
          </span>
        );
      })}
    </code>
  );
}
