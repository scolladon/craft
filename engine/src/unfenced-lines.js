/**
 * `unfenced-lines` — the lines of a markdown text, each with its number in the
 * whole text and its place relative to fenced code blocks.
 */

/**
 * A fenced code block opens on 3+ backticks (no backtick in the info string) or
 * 3+ tildes, at any indentation; the run is captured to match its closer. A
 * closer may sit up to three columns in, as in CommonMark, or as deep as its
 * opener so a list item's fence closes at the item's own indent. The `s` flag
 * lets a tilde fence's info string hold any character, a line separator included.
 */
const FENCE_OPENER = /^([ \t]*)(?:(`{3,})[^`]*|(~{3,}).*)$/s;
const FENCE_CLOSER = /^([ \t]*)(`{3,}|~{3,})[ \t]*$/;
const MAX_CLOSER_MARGIN_INDENT = 3;
const TAB_WIDTH = 4;
// CRLF sources split to the same lines as LF ones, so no pattern sees a `\r`.
const LINE_BREAK = /\r?\n/;

/**
 * @param {string} indent leading spaces and tabs
 * @returns {number} the indent's width in columns
 */
function indentWidth(indent) {
  return indent.replaceAll('\t', ' '.repeat(TAB_WIDTH)).length;
}

/**
 * @param {string} line
 * @returns {{ indent: number, run: string }|undefined} the opener's indent width and
 *   run, or undefined when the line opens no fence
 */
function openedFence(line) {
  const match = FENCE_OPENER.exec(line);
  return match ? { indent: indentWidth(match[1]), run: match[2] ?? match[3] } : undefined;
}

/**
 * A closer uses the opener's character, is at least as long, is indented no
 * deeper than three columns or its opener, and carries no text.
 * @param {string} line
 * @param {{ indent: number, run: string }} fence the open fence
 * @returns {boolean}
 */
function closesFence(line, fence) {
  const match = FENCE_CLOSER.exec(line);
  if (match === null) return false;
  const [, indent, run] = match;
  const withinIndent = indentWidth(indent) <= Math.max(MAX_CLOSER_MARGIN_INDENT, fence.indent);
  return withinIndent && run[0] === fence.run[0] && run.length >= fence.run.length;
}

/**
 * @param {{ indent: number, run: string }|undefined} fence the fence open before `line`
 * @param {string} line
 * @returns {{ indent: number, run: string }|undefined} the fence open after `line`
 */
function fenceAfter(fence, line) {
  if (fence === undefined) return openedFence(line);
  return closesFence(line, fence) ? undefined : fence;
}

/**
 * @param {object|undefined} before the fence open before the line
 * @param {object|undefined} after the fence open after it
 * @returns {'outside'|'opener'|'inside'} a closer counts as inside its block
 */
function roleOf(before, after) {
  if (before !== undefined) return 'inside';
  return after === undefined ? 'outside' : 'opener';
}

/**
 * Every line of `content` with its place: outside any fenced code block, the
 * opener of one, or inside one. An unclosed fence runs to the end of the content.
 * @param {string} content
 * @returns {{ text: string, line: number, role: 'outside'|'opener'|'inside' }[]}
 *   `line` is 1-based in the whole content
 */
export function fenceRoles(content) {
  const rows = [];
  let fence; // the open fence; undefined outside a fence
  for (const [index, text] of content.split(LINE_BREAK).entries()) {
    const before = fence;
    fence = fenceAfter(before, text);
    rows.push({ text, line: index + 1, role: roleOf(before, fence) });
  }
  return rows;
}

/**
 * The lines of `content` outside fenced code blocks.
 * @param {string} content
 * @returns {{ text: string, line: number }[]} `line` is 1-based in the whole content
 */
export function unfencedLines(content) {
  return fenceRoles(content)
    .filter(({ role }) => role === 'outside')
    .map(({ text, line }) => ({ text, line }));
}
