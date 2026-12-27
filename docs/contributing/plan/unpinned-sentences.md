# Plan — unpinned-sentences

> Source: design doc `docs/contributing/design/unpinned-sentences.md` · Rulings R-918 to R-928
> Three parts, in order: the pure module, the main with its bin and wrapper, the wiring.

## Decisions taken by this plan

- **The code below was rehearsed** in a throwaway clone: every RED fails for the reason given, every
  GREEN passes. On `bbe87e9e` with base `8d053a0a` the script printed `30 of 91`, the same 30 as the
  measurement. Copy the blocks. A change needs a reason that a test shows.
- **Five details the design leaves open or gets wrong:**
  - A hook line loses its list marker, as a markdown item does. The base text has its markers stripped,
    so an unchanged `2. load() …` line would read as added.
  - The merge-base is computed in the user's repository, against the head commit of the clone. It only
    reads, and the result is an ancestor of that head, so the clone always holds it.
  - `git merge-base` prints nothing when no commit is common. The message is then
    `unpinned-sentences: git merge-base failed: 1`.
  - A killed test file is killed with its process group. Killing one process would leave its children
    running in a clone that is being removed.
  - When any sentence would get no test file at all, the run stops with the "no test file" message.
    Without this, that sentence would be printed as a survivor that nothing judged.
- **One regex differs in form.** The sentence cut has `(?=\s)` where the design has `(?=\s|$)`. The end
  of a block is a cut in any case, so the result is the same and no branch is left untested.
- **Public surface: none.** The engine modules, the bin and the script are internal to this repository.
  Do not add them to engine/src/index.js, README.md or the guides.
- **Documentation has no part.** CHANGELOG.md and BACKLOG.md belong to the documentation phase.

| Requirement | Part |
|---|---|
| R1, R2, R3, R4, R6 | 2, on the functions of 1 |
| R5 | 2: four processes in the main, `nice` in the wrapper |
| R7 | 3 |
| R8 | 2: the first test of the main; the sentences come from 1 |

After the last part the session runs, once, on a clone checked out at `bbe87e9e`:
`bash scripts/unpinned-sentences.sh 8d053a0a`. Expected: `30 of 91`, with the second known sentence in
the list and not the first.

## Part 1 — The pure module

### Context

Files created:

- `engine/src/unpinned-sentences.js`
- `engine/test/unpinned-sentences.test.js`

Both are ES modules. Read-only helpers, with their current signatures:

- engine/src/unfenced-lines.js: fenceRoles(content) returns one row per line,
  { text, line, role }. role is 'outside', 'opener' or 'inside'. A closing fence counts as inside. text has
  no line break and no carriage return. line starts at 1.
- engine/test-helpers/seeded-random.js: seeded(seed) returns a generator of numbers in [0, 1);
  oneOf(items, random) picks one item.

Lists that see the new files, with nothing to register by hand:

- engine/stryker.conf.json covers engine/src/**/*.js and engine/test/**/*.test.js by glob.
- test/every-test-file-registers.test.js reads every test file and wants one test call in it.
- test/source-hygiene.test.js and engine/test/source-hygiene.test.js scan engine/src. They refuse ruling,
  phase, part and backlog numbers, and the ban list of the first one. In engine/src the only allowed form
  is a comment that holds the words "equivalent mutant". They read tracked files: stage before the gate.
- The stub lint reports TODO, FIXME, HACK, XXX, stub and placeholder as whole words in source.

Limits on the code: functions of 20 lines at most, nesting of 2 at most, no boolean parameter, named
constants. The blocks below respect them.

### TDD steps

**Cycle 1 — the sentences of a rule file.**

RED: create the test file with this content. It fails with `ERR_MODULE_NOT_FOUND`: the module does not exist.

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRuleFile, ruleSentences } from '../src/unpinned-sentences.js';

const AGENT = 'agents/a.md';
const HOOK = 'hooks/h.sh';
const textsOf = (file, text) => ruleSentences(file, text).map((sentence) => sentence.text);
const lines = (...rows) => rows.join('\n');

// ─── which files hold rule text ─────────────────────────────────────────────

const RULE_FILE_ROWS = [
  ['skills/run/SKILL.md', true],
  ['skills/run/parts/deep.md', true],
  ['agents/fixer.md', true],
  ['contracts/core.md', true],
  ['hooks/stop.sh', true],
  ['agents/nested/fixer.md', false],
  ['contracts/nested/core.md', false],
  ['hooks/progress/stop.sh', false],
  ['hooks/hooks.json', false],
  ['skills/run/run.sh', false],
  ['agents/fixer.md.bak', false],
  ['docs/agents/fixer.md', false],
  ['adapters/pi/skills/run.md', false],
];

for (const [file, expected] of RULE_FILE_ROWS) {
  test(`Given the path ${file}, when asked if it is a rule file, then the answer is ${expected}`, () => {
    const sut = isRuleFile;

    const result = sut(file);

    assert.equal(result, expected);
  });
}

// ─── sentences of a markdown file ───────────────────────────────────────────

// 28 characters before the filler, 26 after it: the filler sets the exact length.
const clausePair = (length) => `Keep the first clause whole ${'x'.repeat(length - 54)}; keep the second one too.`;

const MARKDOWN_ROWS = [
  ['a sentence that opens with a code span', 'Run it once more. `git status` tells the state.', ['Run it once more.', '`git status` tells the state.']],
  ['a sentence that opens with a bold word', 'Run it once more. **Never** stop there.', ['Run it once more.', '**Never** stop there.']],
  ['a sentence that ends in bold', '**Run it once more.** Then stop the run.', ['**Run it once more.**', 'Then stop the run.']],
  ['a question and an exclamation', 'Is it red now? Then stop right there! Tell the owner.', ['Is it red now?', 'Then stop right there!', 'Tell the owner.']],
  ['a full stop inside a code span', 'Read `one. Two` before you start.', ['Read `one. Two` before you start.']],
  ['a second sentence after a code span', 'Read `one. Two` before you start. Then stop right there.', ['Read `one. Two` before you start.', 'Then stop right there.']],
  ['an abbreviation before a small letter', 'Use a tool, e.g. a linter, here.', ['Use a tool, e.g. a linter, here.']],
  ['an abbreviation at a line end', lines('Use a tool, e.g.', '  a linter, here.'), ['Use a tool, e.g. a linter, here.']],
  ['a full stop inside a word', 'Read the file.md file first.', ['Read the file.md file first.']],
  ['a sentence of two words', 'Stop there. Then tell the owner.', ['Then tell the owner.']],
  ['a sentence of three words', 'Stop right there. Then tell the owner.', ['Stop right there.', 'Then tell the owner.']],
  ['a heading between two paragraphs', lines('One short rule here', '## A heading of words', 'Two short rules here'), ['One short rule here', 'Two short rules here']],
  ['heading marks inside a sentence', 'Write the ## mark here.', ['Write the ## mark here.']],
  ['a hash that opens no heading', '#hash is not a heading.', ['#hash is not a heading.']],
  ['a blank line of spaces between two paragraphs', lines('One short rule here', '  ', 'Two short rules here'), ['One short rule here', 'Two short rules here']],
  ['a table', lines('| Name | Rule |', '|---|:-:|', '| one | Do it. Then stop. |', '| two | Do not stop |'), ['| one | Do it. Then stop. |', '| two | Do not stop |']],
  ['an indented table with spaces after its bars', lines('  | Name | Rule |  ', '  |---|---|  ', '  | one | Do it. Then stop. |  '), ['| one | Do it. Then stop. |']],
  ['table rows with a cell of dashes', lines('| one rule here | --- |', '| --- | two rules here |'), ['| one rule here | --- |', '| --- | two rules here |']],
  ['a bar inside a paragraph', 'Say a|b or a | b here. Then stop right there.', ['Say a|b or a | b here.', 'Then stop right there.']],
  ['a paragraph whose first word holds a bar', 'a|b is one rule. Then stop right there.', ['a|b is one rule.', 'Then stop right there.']],
  ['a paragraph around a table row', lines('One short rule here', '| a | row alone |', 'Two short rules here'), ['One short rule here', '| a | row alone |', 'Two short rules here']],
  ['a table row of two words', '|one |', []],
  ['the four list markers', lines('- One dash rule', '* One star rule', '1. One number rule', '7a. One letter rule'), ['One dash rule', 'One star rule', 'One number rule', 'One letter rule']],
  ['a dash with no space after it', lines('One short rule', '-not an item'), ['One short rule -not an item']],
  ['a list item over two lines', lines('- One rule that runs', '  over two lines. And a second one.'), ['One rule that runs over two lines.', 'And a second one.']],
  ['a fence inside a list item', lines('- One rule before', '  ```', '  not a rule here', '  ```', '  One rule after'), ['One rule before', 'One rule after']],
  ['a tilde fence', lines('~~~', 'not a rule here', '~~~', 'One rule after'), ['One rule after']],
  ['a frontmatter', lines('---', 'description: not a rule here', '---', 'One rule after'), ['One rule after']],
  ['three dashes that close nothing', lines('---', 'One rule after them'), ['--- One rule after them']],
  ['a second pair of dashes', lines('One rule before', '---', 'One rule between', '---', 'One rule after'), ['One rule before --- One rule between --- One rule after']],
  ['an empty file', '', []],
  ['a clause pair of 100 characters', clausePair(100), [clausePair(100)]],
  ['a clause pair of 101 characters', clausePair(101), [`Keep the first clause whole ${'x'.repeat(47)};`, 'keep the second one too.']],
  ['a clause pair of 100 characters and many spaces', clausePair(100).replace('Keep the', 'Keep    the'), [clausePair(100)]],
  ['a long sentence with a colon in bold', `**Keep the first clause:** ${'x'.repeat(90)} and the rest.`, ['**Keep the first clause:**', `${'x'.repeat(90)} and the rest.`]],
  ['a long sentence with a token of capitals', `Read the last RESOLVE: line of the ledger ${'x'.repeat(90)} here.`, [`Read the last RESOLVE: line of the ledger ${'x'.repeat(90)} here.`]],
  ['a long sentence with a colon after two capitals', `Read the run ID: ${'x'.repeat(90)} is the one to keep.`, ['Read the run ID:', `${'x'.repeat(90)} is the one to keep.`]],
  ['a long sentence with a semicolon in and after parentheses', `Keep it (one part; two parts) as ${'x'.repeat(90)}; then the last part.`, [`Keep it (one part; two parts) as ${'x'.repeat(90)};`, 'then the last part.']],
  ['a long sentence with a semicolon in nested parentheses', `Keep it (one part (deep); and two parts) as ${'x'.repeat(90)} one.`, [`Keep it (one part (deep); and two parts) as ${'x'.repeat(90)} one.`]],
  ['a long sentence with a semicolon in a code span', `Keep it \`one part; and two\` as ${'x'.repeat(90)} one.`, [`Keep it \`one part; and two\` as ${'x'.repeat(90)} one.`]],
  ['a long sentence that opens with a clause of two words', `Two words: ${'x'.repeat(100)} and the rest; then the last part.`, [`Two words: ${'x'.repeat(100)} and the rest;`, 'then the last part.']],
  ['a long sentence that ends with a clause of two words', `Keep the first clause ${'x'.repeat(100)}; two words.`, [`Keep the first clause ${'x'.repeat(100)}; two words.`]],
];

for (const [label, text, expected] of MARKDOWN_ROWS) {
  test(`Given ${label}, when a markdown rule file is read, then its sentences are the expected ones`, () => {
    const sut = textsOf;

    const result = sut(AGENT, text);

    assert.deepEqual(result, expected);
  });
}

test('Given an item over two lines after a heading, when read, then line and offsets point at the raw text', () => {
  const text = lines('# Title', '', '-  First rule of', '   two lines.  Second rule here.');

  const result = ruleSentences(AGENT, text);

  assert.deepEqual(result, [
    { file: AGENT, line: 3, start: 12, end: 39, text: 'First rule of two lines.' },
    { file: AGENT, line: 4, start: 41, end: 58, text: 'Second rule here.' },
  ]);
});

test('Given a CRLF file with a frontmatter and no last line break, when read, then the spans leave the line breaks out', () => {
  const text = '---\r\nname: a\r\n---\r\n- One rule here.\r\n- Two rules here.';

  const result = ruleSentences(AGENT, text);

  assert.deepEqual(
    result.map(({ line, start, end }) => [line, text.slice(start, end)]),
    [[4, 'One rule here.'], [5, 'Two rules here.']],
  );
});

// ─── sentences of a hook ────────────────────────────────────────────────────

const HOOK_ROWS = [
  ['a single-quoted format over two lines', "printf 'One rule here.\nTwo rules here.\n' \"$a\"", ['One rule here.', 'Two rules here.']],
  ['a double-quoted format with escaped quotes', 'printf "Say \\"stop\\" to it. Then stop there." "$a"', ['Say \\"stop\\" to it.', 'Then stop there.']],
  ['a quote spliced into a single-quoted format', "printf 'Read this run'\"'\"'s last line. Then stop there.' x", ["Read this run'\"'\"'s last line.", 'Then stop there.']],
  ['a list marker inside the format', "printf 'Do it:\n1. Read the ledger first.\n' x", ['Read the ledger first.']],
  ['a line that opens with a bar', "printf '| One rule. Two rules here.' x", ['| One rule.', 'Two rules here.']],
  ['an indented printf', "  printf 'One rule here.'", []],
  ['a printf with no quote', 'printf One rule here.', []],
  ['prose outside a printf', '# One rule here.\necho "Two rules here."', []],
];

for (const [label, text, expected] of HOOK_ROWS) {
  test(`Given ${label}, when a hook is read, then its sentences are the expected ones`, () => {
    const sut = textsOf;

    const result = sut(HOOK, text);

    assert.deepEqual(result, expected);
  });
}

test('Given a format over two lines after a comment, when a hook is read, then line and offsets point at the raw text', () => {
  const text = "# top\nprintf 'One rule here.\nTwo rules here.\n'";

  const result = ruleSentences(HOOK, text);

  assert.deepEqual(
    result.map(({ line, start, end }) => [line, text.slice(start, end)]),
    [[2, 'One rule here.'], [3, 'Two rules here.']],
  );
});
```

GREEN: create the module with this content. 66 tests pass.

```js
/**
 * `unpinned-sentences` — the sentences a branch adds to the rule files, the source
 * without one of them, and the test files that can protect it. Pure: no disk, no process.
 */

import { fenceRoles } from './unfenced-lines.js';

const RULE_FILE = /^(?:skills\/.+\.md|(?:agents|contracts)\/[^/]+\.md|hooks\/[^/]+\.sh)$/;
const HOOK_SUFFIX = '.sh';

const FRONTMATTER_FENCE = '---';
const HEADING = /^#{1,6} /;
const TABLE_ROW = /^\s*\|/;
const TABLE_SEPARATOR = /^\s*\|[-| :]+\|\s*$/;
const MARKER = String.raw`(?:[-*]|\d+[a-z]?\.)[ \t]+`;
const LIST_MARKER = new RegExp(`^[ \\t]*${MARKER}`);

// The shell word after a `printf` at column 0, when it opens with a quote.
const PRINTED_WORD = /(?<=^printf )(?=['"])(?:'[^']*'|"(?:\\[^]|[^"\\])*"|[^\s'"])+/gm;

const CODE_SPAN = /`[^`]*`/g;
const INNER_PARENTHESES = /\([^()]*\)/g;
const SENTENCE_END = /[.!?][*_)"']*(?=\s)(?!\s+[a-z])/g;
const CLAUSE_END = /(?<![A-Z]{3})[;:][*]*(?=\s)/g;
const WHOLE_SENTENCE_MAX_CHARS = 100;
const MIN_WORDS = 3;

const isHook = (file) => file.endsWith(HOOK_SUFFIX);
const collapsed = (text) => text.replace(/\s+/g, ' ').trim();
const isShort = (text) => collapsed(text).split(' ').length < MIN_WORDS;

/**
 * @param {string} file repo-relative path
 * @returns {boolean} whether its text steers an agent
 */
export function isRuleFile(file) {
  return RULE_FILE.test(file);
}

/** @returns {number} how many leading rows the frontmatter takes, 0 without one */
function frontmatterLength(rows) {
  if (rows[0].text !== FRONTMATTER_FENCE) return 0;
  return rows.findIndex(({ text }, index) => index > 0 && text === FRONTMATTER_FENCE) + 1;
}

/** The lines of `text` with their fence role and the offset of their first character. */
function rowsWithOffsets(text) {
  const rawLines = text.split('\n');
  let start = 0;
  return fenceRoles(text).map((row, index) => {
    const offset = start;
    start += rawLines[index].length + 1;
    return { ...row, start: offset };
  });
}

function isSkipped({ text, role }, next) {
  if (role !== 'outside' || text.trim() === '' || HEADING.test(text)) return true;
  return TABLE_ROW.test(text) && (TABLE_SEPARATOR.test(text) || TABLE_SEPARATOR.test(next?.text));
}

function blockOf({ text, start }) {
  const marker = LIST_MARKER.exec(text)?.[0] ?? '';
  return { start: start + marker.length, end: start + text.length, whole: TABLE_ROW.test(text) };
}

/** Whether the row carries on the block before it instead of opening one. */
function continuesBlock(row, open) {
  return open !== undefined && !open.whole && !TABLE_ROW.test(row.text) && !LIST_MARKER.test(row.text);
}

function markdownBlocks(text) {
  const rows = rowsWithOffsets(text);
  const bodyStart = frontmatterLength(rows);
  const blocks = []; // equivalent mutant (one entry at the start): it has no offsets, so it reads as an empty sentence and is dropped
  let open;
  for (const [index, row] of rows.entries()) {
    if (index < bodyStart || isSkipped(row, rows[index + 1])) {
      open = undefined;
    } else if (continuesBlock(row, open)) {
      open.end = row.start + row.text.length;
    } else {
      open = blockOf(row);
      blocks.push(open);
    }
  }
  return blocks;
}

/** One block per line of each printed word, without the quotes around the word. */
function hookBlocks(text) {
  return [...text.matchAll(PRINTED_WORD)].flatMap(({ 0: word, index }) => {
    let start = index + 1;
    return word.slice(1, -1).split('\n').map((line) => {
      const block = { ...blockOf({ text: line, start }), whole: false };
      start += line.length + 1;
      return block;
    });
  });
}

/** The same text at the same length, each code span turned into one word with a capital. */
function maskCode(text) {
  return text.replace(CODE_SPAN, (span) => 'X'.padEnd(span.length, 'x'));
}

/** The same text at the same length, without any parenthesis that has its pair. */
function maskParentheses(text) {
  const masked = text.replace(INNER_PARENTHESES, (group) => 'x'.repeat(group.length));
  return masked === text ? text : maskParentheses(masked);
}

/** The spans between the ends of the matches of `pattern` in a masked text. */
function cutAfter(pattern, masked) {
  const ends = [...masked.matchAll(pattern)].map((match) => match.index + match[0].length);
  const cuts = [0, ...ends, masked.length];
  return cuts.slice(1).map((end, index) => ({ start: cuts[index], end }));
}

function joinShortParts(text, parts) {
  const isShortPart = ({ start, end }) => isShort(text.slice(start, end));
  const [first, ...others] = parts;
  return others.reduce((joined, part) => {
    const last = joined.at(-1);
    if (!isShortPart(last) && !isShortPart(part)) return [...joined, part];
    return [...joined.slice(0, -1), { start: last.start, end: part.end }];
  }, [first]);
}

function shifted(spans, by) {
  return spans.map(({ start, end }) => ({ start: start + by, end: end + by }));
}

function clauseSpans(sentence) {
  if (collapsed(sentence).length <= WHOLE_SENTENCE_MAX_CHARS) return [{ start: 0, end: sentence.length }];
  return joinShortParts(sentence, cutAfter(CLAUSE_END, maskParentheses(maskCode(sentence))));
}

function blockSpans(text, block) {
  if (block.whole) return [block];
  const body = text.slice(block.start, block.end);
  const spans = cutAfter(SENTENCE_END, maskCode(body))
    .flatMap(({ start, end }) => shifted(clauseSpans(body.slice(start, end)), start));
  return shifted(spans, block.start);
}

function sentenceAt(file, text, span) {
  const raw = text.slice(span.start, span.end);
  const start = span.start + raw.length - raw.trimStart().length;
  const line = text.slice(0, start).split('\n').length;
  return { file, line, start, end: start + raw.trim().length, text: collapsed(raw) };
}

/**
 * @param {string} file repo-relative path of a rule file
 * @param {string} text its raw text
 * @returns {{ file: string, line: number, start: number, end: number, text: string }[]}
 *   in order; offsets point into the raw text, `text` has its whitespace collapsed
 */
export function ruleSentences(file, text) {
  const blocks = isHook(file) ? hookBlocks(text) : markdownBlocks(text);
  return blocks
    .flatMap((block) => blockSpans(text, block))
    .map((span) => sentenceAt(file, text, span))
    .filter((sentence) => !isShort(sentence.text));
}
```

**Cycle 2 — what the branch adds, and the source without it.**

RED: replace the import of the module in the test file with these two lines.

```js
import { oneOf, seeded } from '../test-helpers/seeded-random.js';
import { addedSentences, isRuleFile, ruleSentences, withoutSentence } from '../src/unpinned-sentences.js';
```

Then append this to the test file. It fails with "does not provide an export named 'addedSentences'".

```js
// ─── sentences the base does not hold ───────────────────────────────────────

const RULE = 'Run no wider gate than this.';
const ADDED_ROWS = [
  ['the same sentence in another file', 'skills/x/SKILL.md', `# T\n\n${RULE}\n`, `- ${RULE}\n`, []],
  ['the same sentence wrapped elsewhere', AGENT, 'Run no wider\n  gate than this.', RULE, []],
  ['the same sentence wrapped at a list marker', AGENT, 'Run no wider\n- gate than this.', RULE, []],
  ['the same sentence under another marker', AGENT, `1. ${RULE}`, `* ${RULE}`, []],
  ['a changed sentence', AGENT, 'Run no wider gate.', RULE, [RULE]],
  ['two files whose joined text forms the sentence', AGENT, 'Run no wider ga', RULE, [RULE]],
];

for (const [label, baseFile, baseText, headText, expected] of ADDED_ROWS) {
  test(`Given a base with ${label}, when the added sentences are read, then they are the expected ones`, () => {
    const baseFiles = [{ file: baseFile, text: baseText }, { file: 'agents/z.md', text: 'te than this.' }];

    const result = addedSentences(baseFiles, [{ file: AGENT, text: headText }]);

    assert.deepEqual(result.map(({ text }) => text), expected);
  });
}

test('Given a numbered line of a hook the base holds, when the added sentences are read, then it is not one of them', () => {
  const files = [{ file: HOOK, text: "printf 'Do it:\n1. Read the ledger first.\n' x" }];

  const result = addedSentences(files, files);

  assert.deepEqual(result, []);
});

test('Given the same new sentence in two files, when the added sentences are read, then each file gives one', () => {
  const headFiles = [{ file: AGENT, text: RULE }, { file: 'agents/b.md', text: RULE }];

  const result = addedSentences([], headFiles);

  assert.deepEqual(result.map(({ file }) => file), [AGENT, 'agents/b.md']);
});

// ─── the source without one sentence ────────────────────────────────────────

const DELETION_ROWS = [
  ['a whole item', AGENT, '- One rule here.\n- Two rules here.\n', 0, '- Two rules here.\n'],
  ['a whole indented paragraph', AGENT, 'x\n\n  One rule here.\n\ny', 0, 'x\n\n\ny'],
  ['a whole item with spaces after it', AGENT, '1. One rule here.  \n\nend', 0, '\nend'],
  ['the last sentence of an item', AGENT, '- Held findings come last. Fix them all.\n', 1, '- Held findings come last. \n'],
  ['the first sentence of an item', AGENT, '- One rule here.  Two rules here.\n', 0, '- Two rules here.\n'],
  ['a middle sentence', AGENT, 'One rule here. Two rules here. Three rules here.', 1, 'One rule here. Three rules here.'],
  ['a sentence over two lines', AGENT, 'One rule here. Two rules\n  here. Three rules here.', 1, 'One rule here. Three rules here.'],
  ['a table row', AGENT, '| a | b |\n|---|---|\n| one | rule |\n| two | rules |\n', 0, '| a | b |\n|---|---|\n| two | rules |\n'],
  ['a CRLF item', AGENT, '- One rule here.\r\n- Two rules here.\r\n', 0, '- Two rules here.\r\n'],
  ['the last line without a break', AGENT, '- One rule here.\n- Two rules here.', 1, '- One rule here.\n'],
  ['a markdown sentence with a conversion', AGENT, 'One %s rule here. Two rules here.', 0, 'Two rules here.'],
  ['hook text with three conversions and a literal percent', HOOK, "printf 'Read %s and %d at 100%% now. Then %s stops there.\n' a 1 b", 0, "printf '%.0s%.0sThen %s stops there.\n' a 1 b"],
  ['a whole hook line with a conversion', HOOK, "printf 'Top.\nRead %s right now.\nEnd.' a", 0, "printf 'Top.\n%.0s\nEnd.' a"],
  ['a whole hook line without a conversion', HOOK, "printf 'Top.\nRead it right now.\nEnd.'", 0, "printf 'Top.\nEnd.'"],
  ['the last line of a format', HOOK, "printf 'Top.\nRead it right now.' a", 0, "printf 'Top.\n' a"],
];

for (const [label, file, source, index, expected] of DELETION_ROWS) {
  test(`Given ${label}, when the sentence is deleted, then the rest of the source stays`, () => {
    const sentence = ruleSentences(file, source)[index];

    const result = withoutSentence(source, sentence);

    assert.equal(result, expected);
  });
}

// ─── a seeded search over every construct ───────────────────────────────────

const SEED = 20261227;
const INPUTS = 400;
const MAX_PIECES = 12;
const PIECES = [
  '- ', '* ', '1. ', '7a. ', '  ', '# Head\n', '\n', '\n\n', '\r\n', '```\n', '~~~\n', '---\n', '| a | b |\n', '|---|---|\n',
  'One rule here. ', 'Stop. ', '**Bold rule here.** ', '`code. Span` opens this one. ', 'Is it (one; two) here? ',
  `Long clause of words ${'y'.repeat(90)}; and a RESOLVE: token: then the rest. `, 'e.g. a word ', '%s and %% here now. ', 'é ☃ 𝒳 here. ',
];
const HOOK_PIECES = PIECES.map((piece) => piece.replaceAll("'", ''));

function drawInput(random) {
  const isHookInput = random() < 0.5;
  const pieces = isHookInput ? HOOK_PIECES : PIECES;
  const body = Array.from({ length: 1 + Math.floor(random() * MAX_PIECES) }, () => oneOf(pieces, random)).join('');
  return isHookInput ? { file: HOOK, text: `printf '${body}' a b\n` } : { file: AGENT, text: body };
}

const withoutBlanksAndMarkers = (text) => text.replace(/^[ \t]*(?:[-*]|\d+[a-z]?\.)[ \t]+/gm, '').replace(/\s+/g, '');

function isFaulty({ file, text }, sentence, previousEnd) {
  const { start, end } = sentence;
  const span = text.slice(start, end);
  if (span.replace(/\s+/g, ' ') !== sentence.text || start < previousEnd) return true;
  if (text.slice(0, start).split('\n').length !== sentence.line) return true;
  const silenced = file === HOOK ? '%.0s'.repeat(span.split('%s').length - 1) : '';
  const kept = `${text.slice(0, start)}${silenced}${text.slice(end)}`;
  return withoutBlanksAndMarkers(withoutSentence(text, sentence)) !== withoutBlanksAndMarkers(kept);
}

function searchFaults(extract) {
  const random = seeded(SEED);
  const found = { faults: [], sentences: 0 };
  for (let drawn = 0; drawn < INPUTS; drawn += 1) {
    const input = drawInput(random);
    const sentences = extract(input.file, input.text);
    found.sentences += sentences.length;
    if (sentences.some((sentence, index) => isFaulty(input, sentence, sentences[index - 1]?.end ?? 0))) found.faults.push(input);
  }
  return found;
}

test('Given seeded inputs that mix every construct, when read and cut, then each span is its text and a deletion takes nothing else', () => {
  const result = searchFaults(ruleSentences);

  assert.deepEqual(result.faults.slice(0, 1), []);
  assert.ok(result.sentences > INPUTS, `only ${result.sentences} sentences were drawn`);
});

test('Given a reader that shifts one offset, when the same search runs, then it finds a fault', () => {
  const shiftedReader = (file, text) =>
    ruleSentences(file, text).map((sentence) => ({ ...sentence, start: sentence.start + 1 }));

  const result = searchFaults(shiftedReader);

  assert.ok(result.faults.length > 0);
});
```

GREEN: add these constants to the module, after `MIN_WORDS` and a blank line.

```js
const LIST_MARKERS = new RegExp(LIST_MARKER, 'gm');
// A line start that holds nothing worth keeping once its sentence is gone.
const BARE_OPENING = new RegExp(`^[ \\t]*(?:${MARKER})?$`);
const LINE_END = /^(?:\r?\n|$)/;
const SPACES_AFTER = /^[ \t]+/;
const CONVERSION = /%%|%[A-Za-z]/g;
const LITERAL_PERCENT = '%%';
// Prints nothing and takes the argument of the conversion it replaces.
const SILENT_CONVERSION = '%.0s';
```

Then append these functions to the module. 91 tests pass.

```js
/**
 * The sentences of the head that the base does not hold anywhere in its rule text, so a
 * sentence that moved, was re-wrapped or got another list marker is not one of them.
 * @param {{ file: string, text: string }[]} baseFiles
 * @param {{ file: string, text: string }[]} headFiles
 */
export function addedSentences(baseFiles, headFiles) {
  const baseText = baseFiles.map(({ text }) => collapsed(text.replace(LIST_MARKERS, ''))).join('\n');
  return headFiles
    .flatMap(({ file, text }) => ruleSentences(file, text))
    .filter((sentence) => !baseText.includes(sentence.text));
}

function silencedConversions(printed) {
  return [...printed.matchAll(CONVERSION)]
    .filter(([conversion]) => conversion !== LITERAL_PERCENT)
    .map(() => SILENT_CONVERSION)
    .join('');
}

/**
 * @param {string} source the raw text the sentence was read from
 * @param {{ file: string, start: number, end: number }} sentence
 * @returns {string} the source without it; a hook keeps one silent conversion per argument
 */
export function withoutSentence(source, { file, start, end }) {
  const lineStart = source.lastIndexOf('\n', start) + 1;
  const kept = isHook(file) ? silencedConversions(source.slice(start, end)) : '';
  const opening = source.slice(lineStart, start) + kept;
  const rest = source.slice(end).replace(SPACES_AFTER, '');
  const head = source.slice(0, lineStart);
  if (BARE_OPENING.test(opening) && LINE_END.test(rest)) return head + rest.replace(LINE_END, '');
  return head + opening + rest;
}
```

**Cycle 3 — the test files.**

RED: replace the import of the module in the test file with this line.

```js
import { addedSentences, isRuleFile, isTestFile, ruleSentences, selectTests, withoutSentence } from '../src/unpinned-sentences.js';
```

Then append this to the test file. It fails with "does not provide an export named 'isTestFile'".

```js
// ─── the tests that can protect a sentence ──────────────────────────────────

const testFile = (file, text = 'reads agents') => ({ file, text });
const TEST_FILES = [
  testFile('test/worktree.test.js'),
  testFile('test/hooks.test.js'),
  testFile('test/reorient-print-call.test.js'),
  testFile('test/skill-text.test.js'),
  testFile('test/git-no-ext-diff.differential.test.js'),
  testFile('test/static-lints-ci.test.js'),
  testFile('test/sync-adapter-agents.test.js'),
  testFile('test/source-hygiene.test.js'),
  testFile('test/a-prose.test.js', 'reads skills'),
  testFile('engine/test/deep/b.test.js', 'reads contracts'),
  testFile('engine/test/hooks.test.js', 'reads hooks'),
  testFile('test/no-rule-text.test.js', 'reads the README'),
];
const QUICK = ['test/a-prose.test.js', 'engine/test/deep/b.test.js', 'engine/test/hooks.test.js'];
const SLOW = TEST_FILES.slice(0, 8).map(({ file }) => file);

const TEST_FILE_ROWS = [
  ['test/a.test.js', true],
  ['engine/test/deep/a.test.js', true],
  ['test/helpers/agents.js', false],
  ['test/a.test.js.snap', false],
  ['adapters/pi/test/a.test.js', false],
  ['test/unpinned-sentences-wiring.test.js', false],
  ['engine/test/unpinned-sentences.test.js', false],
];

for (const [file, expected] of TEST_FILE_ROWS) {
  test(`Given the path ${file}, when asked if it is a test file, then the answer is ${expected}`, () => {
    const sut = isTestFile;

    const result = sut(file);

    assert.equal(result, expected);
  });
}

test('Given a skill sentence, when the tests are selected, then only the quick readers of rule text are', () => {
  const result = selectTests(TEST_FILES, [{ file: 'skills/x/SKILL.md' }]);

  assert.deepEqual(result, QUICK);
});

test('Given a skill sentence and a hook sentence, when the tests are selected, then the slow ones come last', () => {
  const result = selectTests(TEST_FILES, [{ file: 'skills/x/SKILL.md' }, { file: HOOK }]);

  assert.deepEqual(result, [...QUICK, ...SLOW]);
});
```

GREEN: add this import to the module, above the import of `fenceRoles`.

```js
import { basename } from 'node:path';
```

Add these constants after `SILENT_CONVERSION` and a blank line.

```js
const TEST_FILE = /^(?:engine\/)?test\/.+\.test\.js$/;
const READS_RULE_TEXT = /skills|agents|contracts|hooks/;
const OWN_TEST_PREFIX = 'unpinned-sentences';
// They run only for a sentence of a hook. A slow test missing here costs time, never a wrong answer.
const SLOW_TESTS = Object.freeze([
  'test/hooks.test.js',
  'test/reorient-print-call.test.js',
  'test/skill-text.test.js',
  'test/git-no-ext-diff.differential.test.js',
  'test/static-lints-ci.test.js',
  'test/worktree.test.js',
  'test/sync-adapter-agents.test.js',
  'test/source-hygiene.test.js',
]);
```

Then append these functions to the module. 100 tests pass.

```js
/**
 * @param {string} file repo-relative path
 * @returns {boolean} whether it is a test of the repository, the tests of this check left out
 */
export function isTestFile(file) {
  return TEST_FILE.test(file) && !basename(file).startsWith(OWN_TEST_PREFIX);
}

/**
 * @param {{ file: string, text: string }[]} testFiles
 * @param {{ file: string }[]} sentences
 * @returns {string[]} the test files that can protect them, the quick ones first
 */
export function selectTests(testFiles, sentences) {
  const readers = testFiles.filter(({ text }) => READS_RULE_TEXT.test(text)).map(({ file }) => file);
  const quick = readers.filter((file) => !SLOW_TESTS.includes(file));
  if (!sentences.some(({ file }) => isHook(file))) return quick;
  return [...quick, ...readers.filter((file) => SLOW_TESTS.includes(file))];
}
```

REFACTOR: none. Read the module once more against the limits of the context block.

### Gate

Stage the two files first: some of these tests read tracked files only.

`(cd engine && node --test test/unpinned-sentences.test.js test/source-hygiene.test.js test/mutation-config.test.js) && node --test test/source-hygiene.test.js test/every-test-file-registers.test.js && bash scripts/static-lints.sh`

### Commit

`feat(engine): read the added rule sentences and cut one from its source`

## Part 2 — The main, its bin and its wrapper

### Context

Files created:

- `engine/src/unpinned-sentences-main.js`
- `engine/bin/unpinned-sentences.js`
- `scripts/unpinned-sentences.sh` (mode 755, like its neighbours)
- `engine/test/unpinned-sentences-main.test.js`
- `engine/test/unpinned-sentences.bin.test.js`

From Part 1, engine/src/unpinned-sentences.js exports:

- isRuleFile(file) and isTestFile(file), both boolean
- addedSentences(baseFiles, headFiles), files as { file, text }, gives { file, line, start, end, text }
- withoutSentence(source, sentence), gives the new source
- selectTests(testFiles, sentences), gives paths, the quick ones first

Existing helpers:

- engine/src/cli-io.js: EXIT_OK is 0; fail(io, message) writes to stderr and returns 1; safeLabel(value)
  escapes control characters; isEntryPoint(meta) takes import.meta.
- engine/test-helpers/capture-io.js: makeCaptureIo() gives io.stdout and io.stderr, each with joined().

Contract of the script, one row per outcome:

| Outcome | stdout | stderr | Exit |
|---|---|---|---|
| survivors, or none | one line per survivor, then the count line | nothing | 0 |
| nothing added | the "no added sentence" line | nothing | 0 |
| clean copy red | nothing | "the clean copy is red, nothing judged:" and the files | 1 |
| a sentence without any test file | nothing | "no test file reads skills, agents, contracts or hooks" | 1 |
| git refuses | nothing | the words of git, or the failed step and its code | 1 |
| a stop signal | the survivors so far | "stopped by" and the signal | 1 |
| not exactly one argument | nothing | the usage line | 2 |

Each stderr line but the usage opens with "unpinned-sentences: ". Only a complete run prints "UNPINNED:".

Lists that see the new files:

- engine/test/bin-entry-symlink.bin.test.js spawns every bin through a symlink with a nonexistent path, in
  a folder that is no repository. It wants a non-zero exit or some output. This bin exits 1 there: add no
  override.
- scripts/static-lints.sh runs shellcheck on scripts/*.sh.
- The hygiene scans of Part 1 read engine/bin and scripts too.

Traps:

- The bin sets process.exitCode. A call to process.exit would cut piped output.
- The tests pass git an environment of their own. An inherited GIT_DIR would commit into another repository.
- The signals are injected as an event emitter in the main test: a real signal would stop the test runner.
- On macOS, a kill of a process group that has ended and is not reaped yet answers EPERM, not ESRCH. Both
  mean "already ended". The signal tests hold the event loop for one second to reach that state each time.
- A test that waits has a deadline. No test asserts an elapsed time.

### TDD steps

**Cycle 1 — the main.**

RED: create the main test file with this content. It fails with `ERR_MODULE_NOT_FOUND`: the main does not exist.

```js
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { makeCaptureIo } from '../test-helpers/capture-io.js';
import { main } from '../src/unpinned-sentences-main.js';

const PINNED_ENV = Object.freeze({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});
const IDENTITY = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false'];
const DEADLINE_MS = 60_000;
const POLL_MS = 20;

const AGENT = 'agents/fixer.md';
const PINNED = 'Run no wider gate.';
const UNPINNED = 'So does a HIGH or CRITICAL security class you found.';
const BASE_TEXT = '# Fixer\n\nYou fix the findings.\n';
const HEAD_TEXT = `${BASE_TEXT}\n- ${PINNED}\n- ${UNPINNED}\n`;
const PROSE_TEST = `
const fs = require('node:fs');
if (!fs.readFileSync('${AGENT}', 'utf8').includes('${PINNED}')) process.exit(1);
`;

// A base whose only test is green whatever the agent file says.
const GREEN_BASE = Object.freeze({ [AGENT]: BASE_TEXT, 'test/green.test.js': '// agents' });

const scratchFolders = [];

afterEach(() => {
  for (const folder of scratchFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function scratch() {
  const folder = mkdtempSync(join(tmpdir(), 'craft-unpinned-test-'));
  scratchFolders.push(folder);
  return folder;
}

const git = (root, ...args) =>
  execFileSync('git', [...IDENTITY, ...args], { cwd: root, env: PINNED_ENV, encoding: 'utf8', stdio: 'pipe' }).trim();

function commitFiles(root, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'fixture');
  return git(root, 'rev-parse', 'HEAD');
}

/** A repository of two commits: the base holds `baseFiles`, the head adds `headFiles`. */
function fixtureRepository(headFiles, baseFiles = { [AGENT]: BASE_TEXT, 'test/fixer-prose.test.js': PROSE_TEST }) {
  const root = join(scratch(), 'repo');
  mkdirSync(root);
  git(root, 'init', '-q', '-b', 'main');
  const base = commitFiles(root, baseFiles);
  const head = commitFiles(root, headFiles);
  return { root, base, head, commits: `(base ${base.slice(0, 7)}, head ${head.slice(0, 7)})` };
}

const stateOf = (root) => ({
  status: git(root, 'status', '--porcelain'),
  refs: git(root, 'for-each-ref'),
  head: git(root, 'rev-parse', 'HEAD'),
  stash: git(root, 'stash', 'list'),
  index: git(root, 'ls-files', '--stage'),
  text: readFileSync(join(root, AGENT), 'utf8'),
});

function start(repository, { argv = [repository.base], env = PINNED_ENV, ...surroundings } = {}) {
  const io = makeCaptureIo();
  const temp = scratch();
  const code = main(argv, io, { cwd: repository.root, env, temp, ...surroundings });
  return { io, temp, code };
}

async function run(repository, options) {
  const { io, temp, code } = start(repository, options);
  return { code: await code, stdout: io.stdout.joined(), stderr: io.stderr.joined(), left: readdirSync(temp) };
}

async function until(isTrue, label) {
  const deadline = Date.now() + DEADLINE_MS;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error(`waited too long for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

// ─── complete runs ──────────────────────────────────────────────────────────

test('Given one pinned and one unpinned sentence, when the branch is judged, then only the unpinned one is printed and the repository is unchanged', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  const before = stateOf(repository.root);

  const result = await run(repository);

  assert.deepEqual(result, {
    code: 0,
    stdout: `${AGENT}:6 | ${UNPINNED}\nUNPINNED: 1 of 2 added sentences survive ${repository.commits}\n`,
    stderr: '',
    left: [],
  });
  assert.deepEqual(stateOf(repository.root), before);
});

test('Given only a pinned sentence, when the branch is judged from a subfolder, then the count is zero', async () => {
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${PINNED}\n` });

  const result = await run(repository, { cwd: join(repository.root, 'agents') });

  assert.deepEqual([result.code, result.stdout], [0, `UNPINNED: 0 of 1 added sentences survive ${repository.commits}\n`]);
});

test('Given uncommitted text and a base ahead of the branch point, when the branch is judged, then only the commits of the branch count', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  git(repository.root, 'checkout', '-q', '-b', 'ahead', repository.base);
  commitFiles(repository.root, { 'agents/other.md': UNPINNED });
  git(repository.root, 'checkout', '-q', 'main');
  writeFileSync(join(repository.root, AGENT), `${HEAD_TEXT}- One more rule here.\n`);

  const result = await run(repository, { argv: ['ahead'] });

  assert.equal(result.stdout.split('\n').at(-2), `UNPINNED: 1 of 2 added sentences survive ${repository.commits}`);
});

test('Given no added sentence, when the branch is judged, then it says so and runs no test', async () => {
  const marker = join(scratch(), 'ran');
  const leavesMarker = `// agents\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, '');`;
  const repository = fixtureRepository({ 'README.md': 'A sentence of the readme.', 'test/marker.test.js': leavesMarker });

  const result = await run(repository);

  assert.deepEqual(result, { code: 0, stdout: `UNPINNED: no added sentence ${repository.commits}\n`, stderr: '', left: [] });
  assert.equal(existsSync(marker), false);
});

test('Given a hook sentence that only a slow test reads, when the branch is judged, then that test pins it', async () => {
  const hook = "printf 'Read %s right now.\nTell the owner now.\n' \"$1\"\n";
  const slowTest = "if (!require('node:fs').readFileSync('hooks/h.sh', 'utf8').includes('right now')) process.exit(1);";
  const repository = fixtureRepository({ 'hooks/h.sh': hook, 'test/hooks.test.js': slowTest }, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout, `hooks/h.sh:2 | Tell the owner now.\nUNPINNED: 1 of 2 added sentences survive ${repository.commits}\n`);
});

test('Given a survivor that holds a control character, when it is printed, then the character is escaped', async () => {
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- One \u001b[31m rule here.\n` }, GREEN_BASE);

  const result = await run(repository);

  assert.equal(result.stdout.split('\n')[0], `${AGENT}:5 | One \\x1b[31m rule here.`);
});

test('Given a rule file that is a link to a file outside, when the branch is judged, then the link is not read', async () => {
  const outside = join(scratch(), 'outside.md');
  writeFileSync(outside, 'A rule of the outside file.');
  const repository = fixtureRepository({});
  symlinkSync(outside, join(repository.root, 'agents/link.md'));
  const head = commitFiles(repository.root, {});

  const result = await run(repository);

  assert.equal(result.stdout, `UNPINNED: no added sentence (base ${repository.base.slice(0, 7)}, head ${head.slice(0, 7)})\n`);
});

test('Given a test that needs an installed dependency, when the branch is judged, then the clone reaches it and the source keeps it', async () => {
  const files = {
    '.gitignore': 'node_modules/\n',
    [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`,
    'engine/test/needs-dependency.test.js': "// agents\nrequire('installed');",
  };
  const repository = fixtureRepository(files, GREEN_BASE);
  const dependency = join(repository.root, 'engine/node_modules/installed/index.js');
  mkdirSync(dirname(dependency), { recursive: true });
  writeFileSync(dependency, '');

  const result = await run(repository);

  assert.deepEqual([result.code, result.stderr, result.left], [0, '', []]);
  assert.equal(existsSync(dependency), true);
});

// ─── a red file and a flake ─────────────────────────────────────────────────

test('Given a test that is red on its first run only, when the branch is judged, then it counts as green and stderr names it', async () => {
  const marker = join(scratch(), 'ran');
  const flaky = `// agents
const fs = require('node:fs');
if (!fs.existsSync(${JSON.stringify(marker)})) { fs.writeFileSync(${JSON.stringify(marker)}, ''); process.exit(1); }`;
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/flaky.test.js': flaky });

  const result = await run(repository);

  assert.equal(result.code, 0);
  assert.match(result.stdout, /^UNPINNED: 1 of 2 /m);
  assert.equal(result.stderr, 'unpinned-sentences: test/flaky.test.js went red, then green on a second run\n');
});

test('Given more tests than processes, when they run, then four run at once and never five', async () => {
  const folder = scratch();
  const countsItself = `// agents
const fs = require('node:fs');
const own = ${JSON.stringify(folder)} + '/on-' + process.pid;
fs.writeFileSync(own, '');
const seen = fs.readdirSync(${JSON.stringify(folder)}).filter((name) => name.startsWith('on-')).length;
fs.appendFileSync(${JSON.stringify(folder)} + '/seen', seen + '\\n');
setTimeout(() => fs.unlinkSync(own), 300);`;
  const tests = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`test/t${index}.test.js`, countsItself]));
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${UNPINNED}\n`, ...tests }, GREEN_BASE);

  await run(repository);

  const seen = readFileSync(join(folder, 'seen'), 'utf8').trim().split('\n').map(Number);
  assert.equal(Math.max(...seen), 4);
});

test('Given a sentence whose first test is red, when it is judged, then no waiting test starts', async () => {
  const folder = scratch();
  const countsRuns = (name) => `// agents\nrequire('node:fs').appendFileSync(${JSON.stringify(join(folder, name))}, 'x');`;
  const slowRed = (name) => `${countsRuns(name)}\n${PROSE_TEST.replace('process.exit(1)', 'setTimeout(() => process.exit(1), 50)')}`;
  const tests = Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [`test/${name}.test.js`, slowRed(name)]));
  const repository = fixtureRepository({ [AGENT]: `${BASE_TEXT}\n- ${PINNED}\n`, ...tests, 'test/z.test.js': countsRuns('z') });

  await run(repository);

  assert.equal(readFileSync(join(folder, 'z'), 'utf8'), 'x');
});

// ─── runs that judge nothing ────────────────────────────────────────────────

test('Given a clean copy with two red tests, when the branch is judged, then it stops and names both', async () => {
  const red = '// agents\nprocess.exit(1);';
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/b.test.js': red, 'test/a.test.js': red });

  const result = await run(repository);

  assert.deepEqual(result, {
    code: 1,
    stdout: '',
    stderr: 'unpinned-sentences: the clean copy is red, nothing judged: test/a.test.js, test/b.test.js\n',
    left: [],
  });
});

test('Given a test that never ends, when the time limit passes, then it counts as red', async () => {
  const files = { [AGENT]: HEAD_TEXT, 'test/hangs.test.js': '// agents\nsetInterval(() => {}, 1000);' };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  const result = await run(repository, { timeoutMs: 300 });

  assert.equal(result.stderr, 'unpinned-sentences: the clean copy is red, nothing judged: test/hangs.test.js\n');
});

const NO_TEST_FILE = 'unpinned-sentences: no test file reads skills, agents, contracts or hooks\n';

test('Given no test that reads rule text, when the branch is judged, then it stops with that cause', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT }, { [AGENT]: BASE_TEXT, 'test/a.test.js': '' });

  const result = await run(repository);

  assert.deepEqual(result, { code: 1, stdout: '', stderr: NO_TEST_FILE, left: [] });
});

test('Given a hook sentence, an agent sentence and only a slow test, when the branch is judged, then it stops with that cause', async () => {
  const files = { [AGENT]: HEAD_TEXT, 'hooks/h.sh': "printf 'Read it right now.'", 'test/hooks.test.js': '// hooks' };
  const repository = fixtureRepository(files, { [AGENT]: BASE_TEXT });

  const result = await run(repository);

  assert.deepEqual(result, { code: 1, stdout: '', stderr: NO_TEST_FILE, left: [] });
});

test('Given an unknown base, when the branch is judged, then git tells the cause', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });

  const result = await run(repository, { argv: ['no-such-ref'] });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: fatal: Needed a single revision\n', left: [] });
});

test('Given a base with no common commit, when the branch is judged, then the failed step is named', async () => {
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT });
  git(repository.root, 'checkout', '-q', '--orphan', 'apart');
  commitFiles(repository.root, {});
  git(repository.root, 'checkout', '-q', 'main');

  const result = await run(repository, { argv: ['apart'] });

  assert.deepEqual(result, { code: 1, stdout: '', stderr: 'unpinned-sentences: git merge-base failed: 1\n', left: [] });
});

test('Given a folder outside any repository, when the branch is judged, then git tells the cause', async () => {
  const result = await run({ root: scratch(), base: 'HEAD' });

  assert.deepEqual([result.code, result.stdout, result.left], [1, '', []]);
  assert.match(result.stderr, /^unpinned-sentences: fatal: not a git repository/);
});

for (const argv of [[], ['main', 'other']]) {
  test(`Given ${argv.length} arguments, when the check is called, then it prints its usage and exits 2`, async () => {
    const result = await run({ root: scratch() }, { argv });

    assert.deepEqual(result, { code: 2, stdout: '', stderr: 'usage: unpinned-sentences.sh <base-ref>\n', left: [] });
  });
}

// ─── the surroundings of the run ────────────────────────────────────────────

test('Given ambient git and test-runner variables, when the branch is judged, then the result is the same and the other repository is unchanged', async () => {
  const seesEnvironment = `// agents
const { KEPT, NODE_TEST_CONTEXT, GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE } = process.env;
if (KEPT !== 'yes' || NODE_TEST_CONTEXT || GIT_DIR || GIT_WORK_TREE || GIT_INDEX_FILE) process.exit(1);`;
  const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/env.test.js': seesEnvironment });
  const other = fixtureRepository({});
  const before = stateOf(other.root);
  const env = {
    ...PINNED_ENV,
    KEPT: 'yes',
    NODE_TEST_CONTEXT: 'child-v8',
    GIT_DIR: join(other.root, '.git'),
    GIT_WORK_TREE: other.root,
    GIT_INDEX_FILE: join(other.root, '.git/index'),
  };

  const result = await run(repository, { env });

  assert.deepEqual([result.code, result.stderr], [0, '']);
  assert.equal(result.stdout.split('\n').at(-2), `UNPINNED: 1 of 2 added sentences survive ${repository.commits}`);
  assert.deepEqual(stateOf(other.root), before);
});

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  test(`Given a test that is running, when ${name} arrives, then the run stops, its processes end and no clone is left`, async () => {
    const pidFile = join(scratch(), 'pid');
    const startsChild = `// agents
const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));`;
    const endsSoon = '// agents\nsetTimeout(() => {}, 300);';
    const repository = fixtureRepository({ [AGENT]: HEAD_TEXT, 'test/ends.test.js': endsSoon, 'test/runs.test.js': startsChild });
    const signals = new EventEmitter();
    const { io, temp, code } = start(repository, { signals });
    await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '', 'the running test');
    const [clone] = readdirSync(temp);
    // Holds the event loop: a test that ends meanwhile is not reaped when the signal arrives.
    execFileSync('sleep', ['1']);

    signals.emit(name, name);

    assert.equal(await code, 1);
    assert.match(clone, /^craft-unpinned-/);
    assert.equal(io.stderr.joined(), `unpinned-sentences: stopped by ${name}\n`);
    assert.equal(io.stdout.joined(), '');
    assert.deepEqual(readdirSync(temp), []);
    assert.equal(signals.listenerCount(name), 0);
    await until(() => !isRunning(Number(readFileSync(pidFile, 'utf8'))), 'the child of the test to end');
  });
}
```

GREEN: create the main with this content. 24 tests pass, in about 15 seconds.

```js
/**
 * `unpinned-sentences-main` — deletes each sentence a branch adds to the rule files, one at a
 * time and in a throwaway clone, and prints those whose loss leaves the tests green.
 */

import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { EXIT_OK, fail, safeLabel } from './cli-io.js';
import { addedSentences, isRuleFile, isTestFile, selectTests, withoutSentence } from './unpinned-sentences.js';

const EXIT_USAGE = 2;
const USAGE = 'usage: unpinned-sentences.sh <base-ref>\n';
const LABEL = 'unpinned-sentences';
const NO_TEST_FILE = 'no test file reads skills, agents, contracts or hooks';

const TEMP_PREFIX = 'craft-unpinned-';
const DEPENDENCIES = 'engine/node_modules';
// equivalent mutant (no `^`): the mode is the only place of a row where these digits can stand before ` blob `
const REGULAR_FILE_ROW = /^100\d{3} blob (\S+)\t([^]+)/;
const SHORT_SHA_LENGTH = 7;
const MAX_GIT_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_REMOVE_RETRIES = 5;

const MAX_TEST_PROCESSES = 4;
const TEST_TIMEOUT_MS = 120_000;
const STOP_SIGNALS = Object.freeze(['SIGINT', 'SIGTERM', 'SIGHUP']);
// Each would aim a child at another repository, or make a test file run nothing.
const AMBIENT_KEYS = Object.freeze(['NODE_TEST_CONTEXT', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']);
// macOS answers EPERM, not ESRCH, for a group that ended and is not reaped yet.
const GROUP_ENDED_CODES = Object.freeze(['ESRCH', 'EPERM']);

const execFileAsync = promisify(execFile);

function withoutAmbientKeys(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !AMBIENT_KEYS.includes(key)));
}

/** Runs git in `cwd` and gives its output; a failure carries what git said. */
async function git({ env, signal }, cwd, args) {
  try {
    const { stdout } = await execFileAsync('git', args, { cwd, env, signal, maxBuffer: MAX_GIT_OUTPUT_BYTES });
    return stdout;
  } catch (err) {
    throw new Error(err.stderr.trim() || `git ${args[0]} failed: ${err.code}`);
  }
}

const gitLine = async (host, cwd, args) => (await git(host, cwd, args)).trimEnd();

/** A clone of the head commit, linked to the dependencies of the tree it comes from. */
async function cloneHead(host, folder, base) {
  const root = await gitLine(host, host.cwd, ['rev-parse', '--show-toplevel']);
  const named = await gitLine(host, root, ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]);
  const tree = join(folder, 'tree');
  await git(host, root, ['clone', '--quiet', root, tree]);
  if (existsSync(join(root, DEPENDENCIES))) symlinkSync(join(root, DEPENDENCIES), join(tree, DEPENDENCIES));
  const head = await gitLine(host, tree, ['rev-parse', 'HEAD']);
  return { tree, head, base: await gitLine(host, root, ['merge-base', named, head]) };
}

/** The regular files of a commit that are wanted; a link is left out, so no write follows it. */
async function trackedFiles(host, tree, commit, isWanted) {
  const listing = await git(host, tree, ['ls-tree', '-r', '-z', commit]);
  return listing
    .split('\0')
    .map((row) => REGULAR_FILE_ROW.exec(row))
    .filter((match) => match !== null)
    .map(([, blob, file]) => ({ blob, file }))
    .filter(({ file }) => isWanted(file));
}

async function baseTexts(host, { tree, base }) {
  const texts = [];
  for (const { blob, file } of await trackedFiles(host, tree, base, isRuleFile)) {
    texts.push({ file, text: await git(host, tree, ['cat-file', 'blob', blob]) });
  }
  return texts;
}

const headTexts = (tree, files) => files.map(({ file }) => ({ file, text: readFileSync(join(tree, file), 'utf8') }));

/** Ends a test file with every process it started. */
function killGroup(child) {
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (err) {
    if (!GROUP_ENDED_CODES.includes(err.code)) throw err;
  }
}

/** Whether the test file exits 0. It leads its own process group, so a kill leaves nothing behind. */
function runsGreen({ env, signal, timeoutMs }, tree, file) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file], { cwd: tree, env, stdio: 'ignore', detached: true });
    const kill = () => killGroup(child);
    const timer = setTimeout(kill, timeoutMs);
    signal.addEventListener('abort', kill);
    child.once('error', reject);
    child.once('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', kill);
      if (signal.aborted) reject(signal.reason);
      else resolve(code === 0);
    });
  });
}

/** Red twice is red. Red then green is a flake: it counts as green and is told on stderr. */
async function isRed(host, tree, file) {
  if (await runsGreen(host, tree, file)) return false;
  if (!(await runsGreen(host, tree, file))) return true;
  host.io.stderr.write(`${LABEL}: ${safeLabel(file)} went red, then green on a second run\n`);
  return false;
}

/** The red ones of `files`, four at once. No other file starts once `limit` of them are red. */
async function redFiles(host, tree, files, limit) {
  const waiting = [...files];
  const red = [];
  const lane = async () => {
    while (waiting.length > 0 && red.length < limit) {
      const file = waiting.shift();
      if (await isRed(host, tree, file)) red.push(file);
    }
  };
  // Every lane ends before a failure is told, so no child outlives the clone.
  const lanes = await Promise.allSettled(Array.from({ length: MAX_TEST_PROCESSES }, lane));
  const failed = lanes.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
  return red.sort();
}

/** Throws when the unchanged clone cannot judge every sentence. */
async function checkCleanCopy(host, tree, testFiles, sentences) {
  if (sentences.some((sentence) => selectTests(testFiles, [sentence]).length === 0)) throw new Error(NO_TEST_FILE);
  const red = await redFiles(host, tree, selectTests(testFiles, sentences), Infinity);
  if (red.length > 0) throw new Error(`the clean copy is red, nothing judged: ${red.join(', ')}`);
}

async function survives(host, tree, testFiles, sentence) {
  const path = join(tree, sentence.file);
  const source = readFileSync(path, 'utf8');
  try {
    writeFileSync(path, withoutSentence(source, sentence));
    const red = await redFiles(host, tree, selectTests(testFiles, [sentence]), 1);
    return red.length === 0;
  } finally {
    writeFileSync(path, source);
  }
}

async function printSurvivors(host, tree, testFiles, sentences) {
  let count = 0;
  for (const sentence of sentences) {
    if (!(await survives(host, tree, testFiles, sentence))) continue;
    host.io.stdout.write(`${safeLabel(sentence.file)}:${sentence.line} | ${safeLabel(sentence.text)}\n`);
    count += 1;
  }
  return count;
}

async function judgeBranch(host, folder, baseRef) {
  const { tree, base, head } = await cloneHead(host, folder, baseRef);
  const commits = `(base ${base.slice(0, SHORT_SHA_LENGTH)}, head ${head.slice(0, SHORT_SHA_LENGTH)})`;
  const headRules = headTexts(tree, await trackedFiles(host, tree, head, isRuleFile));
  const sentences = addedSentences(await baseTexts(host, { tree, base }), headRules);
  if (sentences.length === 0) {
    host.io.stdout.write(`UNPINNED: no added sentence ${commits}\n`);
    return;
  }
  const testFiles = headTexts(tree, await trackedFiles(host, tree, head, isTestFile));
  await checkCleanCopy(host, tree, testFiles, sentences);
  const count = await printSurvivors(host, tree, testFiles, sentences);
  host.io.stdout.write(`UNPINNED: ${count} of ${sentences.length} added sentences survive ${commits}\n`);
}

async function inTempFolder(parent, act) {
  const folder = mkdtempSync(join(parent, TEMP_PREFIX));
  try {
    await act(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: MAX_REMOVE_RETRIES });
  }
}

/** Turns the stop signals into one abort; the returned function takes the listeners off. */
function abortOnSignals(signals, controller) {
  const stop = (name) => controller.abort(new Error(`stopped by ${name}`));
  for (const name of STOP_SIGNALS) signals.on(name, stop);
  return () => {
    for (const name of STOP_SIGNALS) signals.off(name, stop);
  };
}

/**
 * @param {string[]} argv the base ref, alone
 * @param {{ stdout: { write(s: string): void }, stderr: { write(s: string): void } }} io
 * @param {{ cwd?: string, env?: object, temp?: string, signals?: import('node:events').EventEmitter, timeoutMs?: number }} [surroundings]
 * @returns {Promise<number>} 0 for a complete run, 1 for one that judged nothing or not everything, 2 for a wrong call
 */
export async function main(argv, io, surroundings = {}) {
  if (argv.length !== 1) {
    io.stderr.write(USAGE);
    return EXIT_USAGE;
  }
  const { cwd = process.cwd(), env = process.env, temp = tmpdir(), signals = process, timeoutMs = TEST_TIMEOUT_MS } = surroundings;
  const controller = new AbortController();
  const { signal } = controller;
  const host = { io, cwd, env: withoutAmbientKeys(env), signal, timeoutMs };
  const release = abortOnSignals(signals, controller);
  try {
    await inTempFolder(temp, (folder) => judgeBranch(host, folder, argv[0]));
    return EXIT_OK;
  } catch (err) {
    return fail(io, `${LABEL}: ${safeLabel((signal.aborted ? signal.reason : err).message)}\n`);
  } finally {
    release();
  }
}
```

**Cycle 2 — the bin and the wrapper.**

RED: create the bin test file with this content. It fails with `127 !== 1`: bash finds no wrapper.

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRAPPER = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'unpinned-sentences.sh');
const DEADLINE_MS = 60_000;
const POLL_MS = 20;
const PINNED_ENV = Object.freeze({
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});

function commit(root, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const identity = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false'];
  const options = { cwd: root, env: PINNED_ENV, stdio: 'pipe' };
  execFileSync('git', ['add', '-A'], options);
  execFileSync('git', [...identity, 'commit', '-q', '-m', 'fixture'], options);
}

async function until(isTrue) {
  const deadline = Date.now() + DEADLINE_MS;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error('waited too long for the running test');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

test('Given a test that is running, when the script gets SIGTERM, then it exits 1, names the signal and leaves no clone', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'craft-unpinned-bin-'));
  const [root, temp, marker] = ['repo', 'temp', 'ran'].map((name) => join(scratch, name));
  mkdirSync(root);
  mkdirSync(temp);
  execFileSync('git', ['init', '-q'], { cwd: root, env: PINNED_ENV });
  commit(root, { 'agents/a.md': 'You fix the findings.\n' });
  const hangs = `// agents\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, '');\nsetInterval(() => {}, 1000);`;
  commit(root, { 'agents/a.md': 'Run no wider gate.\n', 'test/hangs.test.js': hangs });
  const sut = spawn('bash', [WRAPPER, 'HEAD~1'], { cwd: root, env: { ...PINNED_ENV, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'] });
  const output = { stdout: '', stderr: '' };
  sut.stdout.on('data', (chunk) => { output.stdout += chunk; });
  sut.stderr.on('data', (chunk) => { output.stderr += chunk; });
  const closed = once(sut, 'close');
  try {
    await until(() => existsSync(marker) || sut.exitCode !== null);

    sut.kill('SIGTERM');

    const [code] = await closed;
    assert.equal(code, 1);
    assert.equal(output.stdout, '');
    assert.match(output.stderr, /^unpinned-sentences: stopped by SIGTERM$/m);
    assert.deepEqual(readdirSync(temp), []);
  } finally {
    sut.kill('SIGKILL');
    rmSync(scratch, { recursive: true, force: true });
  }
});
```

GREEN: create the bin.

```js
#!/usr/bin/env node
import { isEntryPoint } from '../src/cli-io.js';
import { main } from '../src/unpinned-sentences-main.js';
if (isEntryPoint(import.meta)) {
  process.exitCode = await main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr });
}
```

Create the wrapper, then run `chmod +x` on it.

```bash
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# A host that refuses the lower priority runs the check at the normal one.
exec nice -n 19 node "$ROOT/engine/bin/unpinned-sentences.js" "$@"
```

GUARD: engine/test/bin-entry-symlink.bin.test.js passes without an edit. Its sweep finds the new bin, and the
bin exits 1 outside a repository.

REFACTOR: none. Read the main once more against the limits of Part 1.

### Gate

Stage the five files first.

`(cd engine && node --test test/unpinned-sentences.test.js test/unpinned-sentences-main.test.js test/unpinned-sentences.bin.test.js test/bin-entry-symlink.bin.test.js test/source-hygiene.test.js) && node --test test/source-hygiene.test.js test/every-test-file-registers.test.js && bash scripts/static-lints.sh`

### Commit

`feat(engine): print the added rule sentences that no test protects`

## Part 3 — The review wiring

### Context

Files created:

- `docs/contributing/review-tests-only.md`
- `test/unpinned-sentences-wiring.test.js` (CommonJS, like every file of that folder)

Files edited:

- `.claude/workflow.md`: one key in the frontmatter, one body section
- `docs/contributing/README.md`: one table row

The manifest key phases.review.context holds a file path. engine/src/manifest.js checks that the file exists.
The contract block of every reviewer names this path, so the first paragraph of the file sends the other
dimensions away. No skill, agent or contract text changes.

The name of the test file opens with "unpinned-sentences" on purpose: the script leaves its own tests out.

Lists that see the new files:

- scripts/docs-structure-lint.sh, in the static lints, accepts the name.
- The README of the repository counts designs, plans, lessons and rulings only. No count moves.
- test/mutation-scope.test.js, test/skill-text.test.js and test/manifest-lint.test.js read the manifest or its
  linter. They stay green.

### TDD steps

RED: create the wiring test with this content. Its three tests fail with
".claude/workflow.md declares no phases.review.context".

```js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REVIEW_CONTEXT = /^phases:\n(?: .*\n)*? {2}review:\n {4}context: (\S+)$/m;
const SCRIPT_CALL = /^ {4}bash (scripts\/\S+) <base>$/m;

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function reviewContextPath() {
  const match = REVIEW_CONTEXT.exec(read('.claude/workflow.md'));
  assert.ok(match, '.claude/workflow.md declares no phases.review.context');
  return match[1];
}

test('Given the manifest of this repository, when its review context is read, then it names a tracked file', () => {
  const sut = reviewContextPath();

  // The repository of this file, whatever repository the environment names.
  const tracked = execFileSync('git', ['ls-files', '--', sut], { cwd: ROOT, env: { PATH: process.env.PATH }, encoding: 'utf8' });

  assert.strictEqual(tracked, `${sut}\n`);
});

test('Given the review context file, when a reviewer opens it, then its first paragraph sends every other dimension away', () => {
  const [title, firstParagraph] = read(reviewContextPath()).split('\n\n');

  assert.strictEqual(title, '# Review context for the tests dimension only');
  assert.strictEqual(firstParagraph, 'If your dimension is not `tests`, stop reading: nothing below is for you.');
});

test('Given the review context file, when its command is read, then the script it calls exists', () => {
  const match = SCRIPT_CALL.exec(read(reviewContextPath()));

  assert.ok(match, 'the context file holds no script call');
  assert.ok(fs.existsSync(path.join(ROOT, match[1])), `${match[1]} does not exist`);
});
```

GREEN, four edits:

1. Create the context file with this content.

```markdown
# Review context for the tests dimension only

If your dimension is not `tests`, stop reading: nothing below is for you.

On cycle 1, run this once from the working directory, with the Bash timeout at 600000 ms.
`<base>` is the left side of your diff range.

    bash scripts/unpinned-sentences.sh <base>

It prints the sentences this branch adds to skills, agents, contracts and hook text that no test
protects, as `file:line | sentence`. It writes only in a throwaway clone, so your read-only rule
holds, and it is not one of the validation techniques you must leave alone.

- A printed sentence is a lead, not a finding. Report it only when losing it changes what an agent
  does, and name that change. An explanation, or the opening of a list, is not a finding.
- Sentences that one test can pin make one finding.
- `UNPINNED:` opens the last line of a complete run. Without it, report one `PROBE` finding with the
  stderr text: the run judged nothing, or not everything.
- On a later cycle, do not run it.
```

2. In the frontmatter of the manifest, add the review key as the first child of `phases:`, above `validation:`.

```yaml
phases:
  review:
    context: docs/contributing/review-tests-only.md
  validation:
```

3. In the body of the manifest, add this section between "Gates" and "Per-hunk mutation scope".

```markdown
## Review context

The `review` context file is for the `tests` reviewer alone. The contract block names its path:
that reviewer reads it before it starts.
```

4. In the table of the contributor README, add this row above the row of `releasing.md`.

```markdown
| [`review-tests-only.md`](review-tests-only.md) | what the `tests` reviewer of a craft run on this repository reads: the check for added rule sentences that no test protects |
```

Stage the new files: the first test reads tracked files. Three tests pass.

REFACTOR: none.

### Gate

`node --test test/unpinned-sentences-wiring.test.js test/mutation-scope.test.js test/skill-text.test.js test/manifest-lint.test.js test/every-test-file-registers.test.js test/source-hygiene.test.js && bash scripts/manifest-lint.sh .claude/workflow.md && bash scripts/static-lints.sh`

### Commit

`feat(review): have the tests reviewer run the unpinned-sentence check`
