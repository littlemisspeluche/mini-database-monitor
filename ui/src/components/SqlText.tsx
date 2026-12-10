import { collapseWhitespace } from '../lib/format';
import { tokenizeSql } from '../lib/sqlTokens';

const TOKEN_CLASS = {
  keyword: 'font-semibold text-[#3d5f82]',
  string: 'text-[#7a5c2e]',
  number: 'text-[#2f6b5e]',
  param: 'text-[#6b5b8a]',
  comment: 'italic text-text-muted',
} as const;

interface Props {
  sql: string;
  /** Compact table view: one flowing line, at most 3 lines shown. Otherwise the text is shown as is. */
  clamp?: boolean;
}

export function SqlText({ sql, clamp = false }: Props) {
  const text = clamp ? collapseWhitespace(sql) : sql;
  return (
    <code
      className={`font-[ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-[12px] leading-[1.5] text-text ${
        clamp ? 'line-clamp-3 [overflow-wrap:anywhere]' : 'whitespace-pre-wrap'
      }`}
    >
      {tokenizeSql(text).map((token, index) =>
        token.kind === 'text' ? token.text : (
          <span key={index} className={TOKEN_CLASS[token.kind]}>
            {token.text}
          </span>
        ),
      )}
    </code>
  );
}
