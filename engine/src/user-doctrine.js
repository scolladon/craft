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
 * document. An indented fence, a fence behind a list or quote marker and a fence
 * after a line that may open an HTML block need a full markdown parser, and one
 * misread fence flips every later one. A lone carriage return is a line break to
 * some readers and no character to others. From the first such line on, nothing
 * is published.
 */
const INDENT = /^[ \t]/;
const MARKER_FENCE = /^[ \t]*(?:(?:[-+*>]|\d{1,9}[.)])[ \t]*)+(?:`{3,}|~{3,})/;
const HTML_BLOCK_START = /^ {0,3}</;
const CARRIAGE_RETURN = '\r';

const isNestedFence = ({ text, role }) =>
  (role === 'opener' && INDENT.test(text)) || (role === 'outside' && MARKER_FENCE.test(text));

const mayOpenHtmlBlock = ({ text, role }) => role === 'outside' && HTML_BLOCK_START.test(text);

/**
 * @param {{ text: string, line: number, role: string }[]} rows
 * @returns {number} the 1-based line from which fences cannot be placed; Infinity when all can
 */
function firstUnplaceableLine(rows) {
  const htmlLine = rows.find(mayOpenHtmlBlock)?.line ?? Infinity;
  const unplaceable = rows.find(
    (row) =>
      row.text.includes(CARRIAGE_RETURN) || isNestedFence(row) || (row.role === 'opener' && row.line > htmlLine),
  );
  return unplaceable?.line ?? Infinity;
}

function judged({ text, line }) {
  const rule = text.slice(PUBLIC_MARK.length);
  return { rule, line, isPublic: isPublicPhrase(rule) };
}

/**
 * @param {string} content
 * @returns {{ rules: string[], refused: number[], unplaced: { from: number, count: number }|null }}
 *   `refused` holds the 1-based numbers of the marked lines outside the publishable form;
 *   `unplaced` holds the line from which fences cannot be placed and the count of marked
 *   lines left out for it
 */
export function parsePublicRules(content) {
  const rows = fenceRoles(content.replace(BYTE_ORDER_MARK, ''));
  const from = firstUnplaceableLine(rows);
  const marked = rows.filter(({ text }) => text.startsWith(PUBLIC_MARK));
  const placed = marked.filter(({ line, role }) => line < from && role === 'outside').map(judged);
  const count = marked.filter(({ line }) => line >= from).length;
  return {
    rules: placed.filter(({ isPublic }) => isPublic).map(({ rule }) => rule),
    refused: placed.filter(({ isPublic }) => !isPublic).map(({ line }) => line),
    unplaced: count === 0 ? null : { from, count },
  };
}
