// Control characters start a line or drive a terminal, and format characters reorder what is read.
const UNPRINTABLE = /[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu;

export const oneLine = (text) => text.replace(UNPRINTABLE, ' ');
