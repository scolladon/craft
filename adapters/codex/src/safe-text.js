/**
 * Rendering of untrusted text for a line-oriented sink — a TOML basic string
 * or a terminal stream.
 *
 * Both sinks share one hazard: a character that renders as nothing, or that
 * rearranges what renders around it, decides how the rest of the value is read.
 * In TOML an unescaped control character is simply illegal; on a stream a `\r`
 * hides everything written before it, a `\n` forges a whole extra line under
 * this tool's own prefix, a zero-width character hides a difference between two
 * values that look identical, and a bidi override reverses the visible order of
 * the text around it. Since the echoed values are the human-visible safeguard —
 * what is being trusted is shown, not inferred — three classes reach neither sink
 * verbatim: the control characters TOML forbids, every Unicode bidi control, and
 * the BMP's invisible-format blocks.
 *
 * A fourth class is escaped on the stream only: the C1 controls, which a terminal
 * acts on. In a TOML key they stay as written. TOML allows them there, and the
 * key is how an existing table is found: a spelling changed after a table was
 * written would miss it and append a second table for the same key, which TOML
 * refuses.
 *
 * Two classes stay out, and naming them is the point. A code point above the BMP
 * is left as it is: the escape emitted here is four hex digits wide, and a
 * truncated escape would corrupt the very key it is meant to protect. And a
 * character that renders as something other than nothing — a blank-rendering
 * filler, a letter that merely looks like another — is left as it is too, because
 * telling those apart is a confusables problem, not an escaping one.
 */

// Control characters (U+0000-U+001F) plus DEL (U+007F): the two ranges TOML
// forbids unescaped inside a basic string.
const CONTROL_CHAR_UPPER_BOUND = 0x1f;
const DELETE_CHAR_CODE_POINT = 0x7f;
// The C1 controls (U+0080-U+009F): legal in a TOML basic string, but a terminal
// acts on them, and U+009B alone opens a control sequence.
const C1_CONTROL_LOWER_BOUND = 0x80;
const C1_CONTROL_UPPER_BOUND = 0x9f;
const ESCAPE_HEX_DIGITS = 4;

// Legal in a TOML basic string and harmless to a terminal's cursor, but not to
// a reader: zero-width and bidi-formatting characters change what the rendered
// text says without changing what it is. All nine Unicode bidi controls are
// here — U+061C sits far from the other eight, and covering eight of nine is
// covering none — alongside the BMP's invisible-format blocks, each written as
// the range Unicode gives it so no member of a block can be missed.
const INVISIBLE_CODE_POINT_RANGES = Object.freeze([
  Object.freeze([0x00ad, 0x00ad]),
  Object.freeze([0x061c, 0x061c]),
  Object.freeze([0x200b, 0x200f]),
  Object.freeze([0x202a, 0x202e]),
  Object.freeze([0x2060, 0x206f]),
  Object.freeze([0xfeff, 0xfeff]),
]);

function isInvisibleCodePoint(codePoint) {
  return INVISIBLE_CODE_POINT_RANGES.some(([first, last]) => codePoint >= first && codePoint <= last);
}

function isControlCodePoint(codePoint) {
  return (
    codePoint <= CONTROL_CHAR_UPPER_BOUND ||
    codePoint === DELETE_CHAR_CODE_POINT ||
    isInvisibleCodePoint(codePoint)
  );
}

function isUnsafeOnStream(codePoint) {
  const isC1Control = codePoint >= C1_CONTROL_LOWER_BOUND && codePoint <= C1_CONTROL_UPPER_BOUND;
  return isC1Control || isControlCodePoint(codePoint);
}

function toControlEscape(codePoint) {
  return `\\u${codePoint.toString(16).toUpperCase().padStart(ESCAPE_HEX_DIGITS, '0')}`;
}

function escapeWhere(text, isEscaped) {
  return Array.from(text)
    .map((char) => {
      const codePoint = char.codePointAt(0);
      return isEscaped(codePoint) ? toControlEscape(codePoint) : char;
    })
    .join('');
}

/**
 * Replace every character that renders as nothing, or that rearranges what
 * renders around it, with its `\uXXXX` escape — leaving every character that
 * shows itself honestly as it stands. The C1 controls stay as written too: a TOML
 * key is found by its spelling, and `toDisplayText` escapes them on a stream.
 *
 * @param {string} text
 * @returns {string}
 */
export function escapeControlChars(text) {
  return escapeWhere(text, isControlCodePoint);
}

/**
 * Render an arbitrary value as one line of display text. Nothing validates the
 * shape of what the server sends, so a non-string is coerced rather than left
 * to reach a stream as-is. On a stream the C1 controls are escaped as well.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function toDisplayText(value) {
  return escapeWhere(String(value), isUnsafeOnStream);
}
