type SqlTokenKind = 'keyword' | 'string' | 'number' | 'param' | 'comment' | 'text';
interface SqlToken {
  kind: SqlTokenKind;
  text: string;
}

const KEYWORDS = new Set(
  (
    'select from where and or not insert into values update set delete join left right inner outer full cross on ' +
    'group by order having limit offset as in is null like ilike between case when then else end distinct union all ' +
    'with returning exists desc asc using create alter drop table index begin commit rollback default true false ' +
    'over partition interval cast any for fetch only nulls first last conflict do nothing'
  ).split(' '),
);

// Groups: 1 comment, 2 string, 3 parameter ($1), 4 number, 5 word, 6 anything else.
const TOKEN = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*')|(\$\d+)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g;

/** A small SQL tokenizer for display only (not a parser). pg_stat_statements text uses $1, $2, ... for constants. */
export function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  const push = (kind: SqlTokenKind, text: string) => {
    const last = tokens[tokens.length - 1];
    if (kind === 'text' && last?.kind === 'text') {
      last.text += text; // merge runs of plain text
    } else {
      tokens.push({ kind, text });
    }
  };
  for (const match of sql.matchAll(TOKEN)) {
    const [text, comment, string, param, number, word] = match;
    if (comment) push('comment', text);
    else if (string) push('string', text);
    else if (param) push('param', text);
    else if (number) push('number', text);
    else if (word && KEYWORDS.has(word.toLowerCase())) push('keyword', text);
    else push('text', text);
  }
  return tokens;
}
