/**
 * `unpinned-sentences` — the sentences a branch adds to the rule files, the source
 * without one of them, and the test files that can protect it. Pure: no disk, no process.
 */

import { basename } from 'node:path';
import { fenceRoles } from './unfenced-lines.js';

const RULE_FILE = /^(?:skills\/.+\.md|(?:agents|contracts)\/[^/]+\.md|hooks\/[^/]+\.sh)$/;
const HOOK_SUFFIX = '.sh';

const FRONTMATTER_FENCE = '---';
const HEADING = /^#{1,6} /;
const TABLE_ROW = /^\s*\|/;
const TEXTLESS_ROW = /^\s*\|[-| :]+\|\s*$/;
// Every cell holds dashes: only such a row makes a header of the row above it.
const TABLE_SEPARATOR = /^\s*\|(?: *:?-+:? *\|)+\s*$/;
const MARKER = String.raw`(?:[-*]|\d+[a-z]?\.)[ \t]+`;
const LIST_MARKER = new RegExp(`^[ \\t]*${MARKER}`);

const PRINTF = String.raw`^printf(?:[ \t]|\\\n)+`;
// One quoted string, whole, in which the shell expands nothing: no cut can leave it.
const PLAIN_FORMAT = String.raw`('[^']*'|"(?:\\[^]|[^"\\$\x60])*")(?![^\s;&|<>])`;
// Any other word that holds a quote, and an option, which puts the format further.
const OTHER_FORMAT = String.raw`(?:-|(?:\\[^]|[^\s;&|<>'"\\])*['"])`;
const QUOTED_PRINTF = new RegExp(`${PRINTF}(?:${PLAIN_FORMAT}|${OTHER_FORMAT})`, 'gm');

const CODE_SPAN = /`[^`]*`/g;
const INNER_PARENTHESES = /\([^()]*\)/g;
const SENTENCE_END = /[.!?][*_)"']*(?=\s)(?!\s+[a-z])/g;
const CLAUSE_END = /(?<![A-Z]{3})[;:][*]*(?=\s)/g;
const WHOLE_SENTENCE_MAX_CHARS = 100;
const MIN_WORDS = 3;

const LIST_MARKERS = new RegExp(LIST_MARKER, 'gm');
// A line start that holds nothing worth keeping once its sentence is gone.
const BARE_OPENING = new RegExp(`^[ \\t]*(?:${MARKER})?$`);
const LINE_END = /^(?:\r?\n|$)/;
const SPACES_AFTER = /^[ \t]+/;
const CONVERSION = /%%|%[A-Za-z]/g;
const LITERAL_PERCENT = '%%';
// Prints nothing and takes the argument of the conversion it replaces.
const SILENT_CONVERSION = '%.0s';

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
  return TABLE_ROW.test(text) && (TEXTLESS_ROW.test(text) || TABLE_SEPARATOR.test(next?.text));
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

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

/** One block per line of a quoted word, without its quotes. */
function wordBlocks(word, wordStart) {
  let start = wordStart + 1;
  return word.slice(1, -1).split('\n').map((line) => {
    const block = { ...blockOf({ text: line, start }), whole: false };
    start += line.length + 1;
    return block;
  });
}

/** Throws on a format it cannot cut safely: a script that no longer parses would read as a red test. */
function hookBlocks(file, text) {
  return [...text.matchAll(QUOTED_PRINTF)].flatMap(({ 0: command, 1: word, index }) => {
    if (word === undefined) throw new Error(`${file}:${lineAt(text, index)} holds a printf format that is not one plain quoted string`);
    return wordBlocks(word, index + command.length - word.length);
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
  return { file, line: lineAt(text, start), start, end: start + raw.trim().length, text: collapsed(raw) };
}

/**
 * @param {string} file repo-relative path of a rule file
 * @param {string} text its raw text
 * @returns {{ file: string, line: number, start: number, end: number, text: string }[]}
 *   in order; offsets point into the raw text, `text` has its whitespace collapsed
 * @throws {Error} when a hook prints a format that is not one plain quoted string
 */
export function ruleSentences(file, text) {
  const blocks = isHook(file) ? hookBlocks(file, text) : markdownBlocks(text);
  return blocks
    .flatMap((block) => blockSpans(text, block))
    .map((span) => sentenceAt(file, text, span))
    .filter((sentence) => !isShort(sentence.text));
}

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
