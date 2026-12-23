/**
 * `user-doctrine` — the publishable rules of a user-level doctrine file. The file
 * is private: only its marked lines are read as rules, and a marked line that may
 * not be published is reported by its number alone, never by its text.
 */

import { isPublicPhrase } from './public-phrase.js';
import { fenceRoles } from './unfenced-lines.js';

const PUBLIC_MARK = 'PUBLIC: ';
const BYTE_ORDER_MARK = /^\uFEFF/;

/*
 * The fence scanner is exact only while every fence starts at column 0 of the
 * document. An indented fence and a fence behind a list or quote marker need a
 * full markdown parser, and one misread fence flips every later one. A line that
 * may open an HTML block can hide what follows from a reader, a rule the owner
 * commented out included. A lone carriage return is a line break to some readers
 * and no character to others. From the first such line on, nothing is published.
 */
const INDENT = /^[ \t]/;
const MARKER_FENCE = /^[ \t]*(?:(?:[-+*>]|\d{1,9}[.)])[ \t]*)+(?:`{3,}|~{3,})/;
const HTML_BLOCK_START = /^ {0,3}</;
const CARRIAGE_RETURN = '\r';
const BLANK = /^[ \t]*$/;

const isNestedFence = ({ text, role }) =>
  (role === 'opener' && INDENT.test(text)) || (role === 'outside' && MARKER_FENCE.test(text));

const mayOpenHtmlBlock = ({ text, role }) => role === 'outside' && HTML_BLOCK_START.test(text);

const isUnplaceable = (row) => row.text.includes(CARRIAGE_RETURN) || isNestedFence(row) || mayOpenHtmlBlock(row);

/**
 * @param {{ text: string, line: number, role: string }[]} rows
 * @returns {number} the 1-based line from which the file cannot be placed; Infinity when all of it can
 */
function firstUnplaceableLine(rows) {
  return rows.find(isUnplaceable)?.line ?? Infinity;
}

/**
 * A marked line is read only where a paragraph starts: at the top of the file,
 * below a blank line or below the end of a fence. Text that a reader hides inside
 * a paragraph (a comment, a link title, a reference definition) cannot then hold it.
 * @param {{ text: string, role: string }[]} rows
 * @param {number} line 1-based
 * @returns {boolean}
 */
function startsParagraph(rows, line) {
  if (line === 1) return true;
  const above = rows[line - 2]; // rows[line - 1] is the row of the 1-based line itself
  return above.role !== 'outside' || BLANK.test(above.text);
}

/**
 * @param {{ text: string, role: string }[]} rows
 * @param {{ text: string, line: number }[]} candidates the marked lines outside a fence, above the first unplaceable line
 * @returns {{ rules: string[], refused: number[], attached: number[] }}
 */
function sortMarked(rows, candidates) {
  const sorted = { rules: [], refused: [], attached: [] };
  let lastRuleLine; // a rule holds nothing a reader hides, so the marked line below it still stands alone
  for (const { text, line } of candidates) {
    const rule = text.slice(PUBLIC_MARK.length);
    if (!isPublicPhrase(rule)) sorted.refused.push(line);
    else if (lastRuleLine === line - 1 || startsParagraph(rows, line)) {
      sorted.rules.push(rule);
      lastRuleLine = line;
    } else sorted.attached.push(line);
  }
  return sorted;
}

/**
 * @param {string} content
 * @returns {{ rules: string[], refused: number[], attached: number[], unplaced: { from: number, count: number }|null }}
 *   `refused` holds the 1-based numbers of the marked lines outside the publishable form;
 *   `attached` those of the marked lines that start no paragraph; `unplaced` the line from
 *   which the file cannot be placed and the count of marked lines left out for it
 */
export function parsePublicRules(content) {
  const rows = fenceRoles(content.replace(BYTE_ORDER_MARK, ''));
  const from = firstUnplaceableLine(rows);
  const marked = rows.filter(({ text }) => text.startsWith(PUBLIC_MARK));
  const placed = marked.filter(({ line, role }) => line < from && role === 'outside');
  const count = marked.filter(({ line }) => line >= from).length;
  return { ...sortMarked(rows, placed), unplaced: count === 0 ? null : { from, count } };
}
