/**
 * `unfenced-lines` — the lines of a markdown text that sit outside fenced code
 * blocks, each with its number in the whole text.
 */

/**
 * A fenced code block opens on 3+ backticks (no backtick in the info string) or
 * 3+ tildes, at any indentation; the run is captured to match its closer. A
 * closer may sit up to three columns in, as in CommonMark, or as deep as its
 * opener so a list item's fence closes at the item's own indent.
 */
const FENCE_OPENER = /^([ \t]*)(?:(`{3,})[^`]*|(~{3,}).*)$/;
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
 * The lines of `content` outside fenced code blocks. An unclosed fence runs to
 * the end of the content.
 * @param {string} content
 * @returns {{ text: string, line: number }[]} `line` is 1-based in the whole content
 */
export function unfencedLines(content) {
  const lines = [];
  let fence; // the open fence; undefined outside a fence
  for (const [index, text] of content.split(LINE_BREAK).entries()) {
    if (fence !== undefined) {
      fence = closesFence(text, fence) ? undefined : fence;
      continue;
    }
    fence = openedFence(text);
    if (fence === undefined) lines.push({ text, line: index + 1 });
  }
  return lines;
}
