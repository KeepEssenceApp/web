/**
 * A sentence of two clauses, in two (web#529): the first clause with the mark that ends it (and the space after the
 * mark, where the language writes one), and the last clause. The page keeps the last clause whole, so that a line
 * too short for the sentence breaks after the mark, not a character or two before the sentence's end.
 *
 * The cut is after the first comma or full stop that has words after it: `，` or `。` in Chinese, `, ` or `. ` in
 * English. Put together again the two are the sentence, character for character. A sentence with no such mark is
 * given back whole with nothing as its last clause, and then nothing is kept together: tests/last-clause.test.ts
 * holds the sentences that are cut to having their mark, in both languages.
 */
const CUT = /^(.*?(?:[，。]|[,.] ))(\S.*)$/;

export function lastClause(sentence: string): [first: string, last: string] {
  const m = CUT.exec(sentence);
  return m ? [m[1], m[2]] : [sentence, ""];
}
