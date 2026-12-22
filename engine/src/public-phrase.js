/**
 * `public-phrase` — whether a text may be published: short words of letters and
 * digits, so that no path, address, identifier or sentence passes.
 */

export const MAX_PUBLIC_PHRASE_LENGTH = 80;

// Inside a word, an apostrophe or a hyphen only comes before a letter.
const WORD = String.raw`[\p{L}\p{Nd}]+(?:['-]\p{L}[\p{L}\p{Nd}]*)*`;
const PHRASE = new RegExp(`^${WORD}(?: ${WORD})*$`, 'u');
// Some letters render as nothing, so the letter class alone would let hidden text through.
const HIDDEN = /\p{Default_Ignorable_Code_Point}/u;

/**
 * @param {string} text
 * @returns {boolean}
 */
export function isPublicPhrase(text) {
  return text.length <= MAX_PUBLIC_PHRASE_LENGTH && PHRASE.test(text) && !HIDDEN.test(text);
}
