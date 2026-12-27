import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';
import { addedSentences, isRuleFile, isTestFile, ruleSentences, selectTests, withoutSentence } from '../src/unpinned-sentences.js';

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
  ['a table row with no text after a rule row', lines('| Name | Rule |', '|---|---|', '| one | rule here |', '| | |', '| two | rules here |'), ['| one | rule here |', '| two | rules here |']],
  ['a table row with one cell of dashes after a rule row', lines('| Name | Rule |', '|---|---|', '| one | rule here |', '| - | |'), ['| one | rule here |']],
  ['a bar inside a paragraph', 'Say a|b or a | b here. Then stop right there.', ['Say a|b or a | b here.', 'Then stop right there.']],
  ['a paragraph whose first word holds a bar', 'a|b is one rule. Then stop right there.', ['a|b is one rule.', 'Then stop right there.']],
  ['a paragraph around a table row', lines('One short rule here', '| a | row alone |', 'Two short rules here'), ['One short rule here', '| a | row alone |', 'Two short rules here']],
  ['a table row of two words', '|one |', []],
  ['an indented table row with no text', '  | | |', []],
  ['a table row with no text and spaces after its last bar', '| | |  ', []],
  ['a table row before a row that ends in a cell of dashes', lines('| one rule here |', '| two rules here | --- |'), ['| one rule here |', '| two rules here | --- |']],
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
  ['a double-quoted format with escaped quotes', 'printf "Say \\"stop it\\" to it. Then stop there." "$a"', ['Say \\"stop it\\" to it.', 'Then stop there.']],
  ['a format after two spaces', "printf  'One rule here.' x", ['One rule here.']],
  ['a format on the line after its printf', "printf \\\n  'One rule here.' x", ['One rule here.']],
  ['a format that a semicolon follows', "printf 'One rule here.';echo 'Two rules here.'", ['One rule here.']],
  ['a single-quoted format that names a quoted printf at column 0', "printf 'One rule here.\nprintf \"Two rules here.\"x\n' x", ['One rule here.', 'printf "Two rules here."x']],
  ['a printf whose second word is quoted', "printf %s 'One rule here.'", []],
  ['a printf whose word holds an escaped quote', "printf \\' One rule here.", []],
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

const REFUSED_FORMATS = [
  ['a quote spliced between two single-quoted pieces', "'Read this run'\"'\"'s last line. Then stop there.'"],
  ['an escaped quote between two single-quoted pieces', "'\n'\\''\\t'"],
  ['two quoted pieces side by side', "'One rule here.''Two rules here.'"],
  ['plain text after its quotes', "'One rule here.'x"],
  ['plain text before its quotes', "x'One rule here.'"],
  ['an escaped space before its quotes', "x\\ 'One rule here.'"],
  ['a command substitution', '"\\n $(printf "a b c. d e f.")"'],
  ['a backtick substitution', '"\\n `printf "a b c. d e f."`"'],
  ['a command substitution with no inner quote', '"Read $(echo One rule. Then stop there) now."'],
  ['a backtick substitution with no inner quote', '"Read `echo One rule. Then stop there` now."'],
  ['a parameter expansion', '"\\n ${1:-"a b c. d e f."}"'],
  ['escapes read by the shell', "$'One rule here. Then \\' stop there.'"],
  ['no closing quote', "'One rule here."],
  ['an option before it', "-- 'One rule here.'"],
];

for (const [label, format] of REFUSED_FORMATS) {
  test(`Given a printf at column 0 whose format has ${label}, when the hook is read, then it throws and names the line`, () => {
    const text = `# top\nprintf ${format} "$1"\n`;

    const sut = () => ruleSentences(HOOK, text);

    assert.throws(sut, { message: `${HOOK}:2 holds a printf format that is not one plain quoted string` });
  });
}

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

// ─── a seeded search over the shapes of a printed word ─────────────────────

const SHELL_INPUTS = 1200;
const MAX_WORD_PIECES = 3;
const MAX_TEXT_PIECES = 5;
const PRINTF_OPENINGS = ['printf ', 'printf  ', 'printf \\\n'];
const AFTER_WORD = [' "$1"\necho tail \'x y z. A b c.\'\n', '\n', ";echo 'x y z. A b c.'\n", '|cat\n'];
const PLAIN_TEXTS = ['One rule here. ', 'Stop. ', 'Is it (one; two) here?', '\n', '- ', '%s and %% here. ', '# '];
const SINGLE_QUOTED_TEXTS = [...PLAIN_TEXTS, '\\', '"', '$(', '`'];
const DOUBLE_QUOTED_TEXTS = [
  ...PLAIN_TEXTS, '\\"', '\\\\', '\\\n', '\\`', "'", '$', '$1', '$(printf "a b c. D e f.")', '`printf "a b c. D e f."`',
  '${1:-"a b c. D e f."}', '$((1 + 2))', '$(echo a b c. D e f.)', '`echo a b c. D e f.`',
];
const UNQUOTED_PIECES = ["\\'", '\\ ', 'word', "$'A b c.\\' D e f.'"];

const drawText = (texts, random) =>
  Array.from({ length: 1 + Math.floor(random() * MAX_TEXT_PIECES) }, () => oneOf(texts, random)).join('');

const WORD_PIECES = [
  (random) => `'${drawText(SINGLE_QUOTED_TEXTS, random)}'`,
  (random) => `"${drawText(DOUBLE_QUOTED_TEXTS, random)}"`,
  (random) => oneOf(UNQUOTED_PIECES, random),
];

function drawScript(random) {
  const opening = `# top\n${oneOf(PRINTF_OPENINGS, random)}`;
  const pieces = Array.from({ length: 1 + Math.floor(random() * MAX_WORD_PIECES) }, () => oneOf(WORD_PIECES, random)(random));
  return { opening, word: pieces.join(''), rest: oneOf(AFTER_WORD, random) };
}

/** Whether bash can parse the script. It runs none of it, reads no startup file and finds no command. */
function parses(script) {
  const { status, error } = spawnSync('/bin/bash', ['--noprofile', '--norc', '-n'], { input: script, env: { PATH: '' }, stdio: ['pipe', 'ignore', 'ignore'] });
  if (error) throw error;
  return status === 0;
}

function sentencesUnlessRefused(text) {
  try {
    return ruleSentences(HOOK, text);
  } catch (err) {
    assert.match(err.message, /not one plain quoted string$/);
    return undefined;
  }
}

function breaksScript({ opening, word, rest }, sentence) {
  const text = opening + word + rest;
  const isInsideWord = sentence.start > opening.length && sentence.end < opening.length + word.length;
  return !isInsideWord || !parses(withoutSentence(text, sentence));
}

test('Given seeded scripts that mix every quoting, when a hook sentence is deleted, then only text inside the printed word goes and bash still parses the script', () => {
  const random = seeded(SEED);
  const result = { faults: [], sentences: 0, refused: 0 };

  for (let drawn = 0; drawn < SHELL_INPUTS; drawn += 1) {
    const script = drawScript(random);
    const text = script.opening + script.word + script.rest;
    const sentences = sentencesUnlessRefused(text);
    if (sentences === undefined) result.refused += 1;
    else if (sentences.length > 0 && parses(text)) {
      result.sentences += sentences.length;
      if (sentences.some((sentence) => breaksScript(script, sentence))) result.faults.push(text);
    }
  }

  assert.deepEqual(result.faults.slice(0, 1), []);
  assert.ok(result.sentences > 50 && result.refused > 50, `${result.sentences} sentences, ${result.refused} refused scripts`);
});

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
