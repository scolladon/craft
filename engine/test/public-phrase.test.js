import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PUBLIC_PHRASE_LENGTH, isPublicPhrase } from '../src/public-phrase.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const ACCEPTED = [
  ['words and blanks', 'types over runtime checks'],
  ['a hyphen before a letter', 'no-any'],
  ['an apostrophe before a letter', "the owner's rule"],
  ['one-character accented letters', '\u00e9tat partag\u00e9'],
  ['a word in another script', '\u043f\u0440\u0430\u0432\u0438\u043b\u043e'],
  ['letters then digits', 'v2'],
  ['a digit of another script', 'v\u0662'],
  ['digits as words', '2 of 3'],
  ['a single letter', 'x'],
  ['80 letters', 'a'.repeat(80)],
];

const REFUSED = [
  ['81 letters', 'a'.repeat(81)],
  ['a home path', '~/x'],
  ['an absolute path', 'see /srv/private/notes.md'],
  ['a drive path', 'C:\\x'],
  ['a file name', 'notes.md'],
  ['a mail address', 'a@b.c'],
  ['a link', 'https://x'],
  ['a ruling-like id', 'R-123 says'],
  ['a doctrine-like id', 'D-9'],
  ['a hyphen before a digit', 'a-1'],
  ['a comma', 'YAGNI, KISS'],
  ['parentheses', 'a (b)'],
  ['a period and a colon', 'a. Rejected: b'],
  ['an arrow', 'a -> b'],
  ['an underscore', 'a_b'],
  ['an empty text', ''],
  ['a leading blank', ' a'],
  ['a trailing blank', 'a '],
  ['two blanks between words', 'a  b'],
  ['a trailing hyphen', 'a-'],
  ['a leading hyphen', '-a'],
  ['a leading apostrophe', "'a"],
  ['a double hyphen', 'a--b'],
  ['an apostrophe then a hyphen', "a'-b"],
  ['a tab', 'a\tb'],
  ['a no-break space', 'a\u00a0b'],
  ['a trailing line feed', 'a\n'],
  ['a zero-width space', 'a\u200bb'],
  ['a right-to-left override', 'a\u202eb'],
  ['a Hangul filler', 'a\u3164b'],
  ['a Hangul choseong filler', 'a\u115fb'],
  ['a Hangul jungseong filler', 'a\u1160b'],
  ['a halfwidth Hangul filler', 'a\uffa0b'],
  ['a combining accent', 'e\u0301tat'],
  ['a vulgar fraction', '\u00bd'],
  ['a typographic apostrophe', 'the owner\u2019s rule'],
];

describe('isPublicPhrase', () => {
  for (const [name, text] of ACCEPTED) {
    it(`Given ${name}, when the text is judged, then it is publishable`, () => {
      const sut = isPublicPhrase;

      const result = sut(text);

      assert.equal(result, true);
    });
  }

  for (const [name, text] of REFUSED) {
    it(`Given ${name}, when the text is judged, then it is refused`, () => {
      const sut = isPublicPhrase;

      const result = sut(text);

      assert.equal(result, false);
    });
  }

  it('Given the length limit, when it is read, then it is 80 characters', () => {
    const sut = MAX_PUBLIC_PHRASE_LENGTH;

    const result = sut;

    assert.equal(result, 80);
  });
});

const LONG_LENGTH = 100000;
const BUDGET_MICROSECONDS = 1000000;
// A pattern that backtracks is slow on a short text too: the length cap stops only the long ones.
const UNDER_THE_CAP = 28;
const TIMED_SHAPES = [
  ['one word of 100000 letters and a mark', `${'a'.repeat(LONG_LENGTH)}!`],
  ['100000 characters of hyphenated letters and a mark', `${'a-'.repeat(LONG_LENGTH / 2)}!`],
  ['100000 characters of one-letter words and a mark', `${'a '.repeat(LONG_LENGTH / 2)}!`],
  ['one word of 28 letters and a mark', `${'a'.repeat(UNDER_THE_CAP)}!`],
  ['28 characters of hyphenated letters and a mark', `${'a-'.repeat(UNDER_THE_CAP / 2)}!`],
];

describe('isPublicPhrase, on the shapes that make a pattern backtrack', () => {
  for (const [name, text] of TIMED_SHAPES) {
    it(`Given ${name}, when the text is judged, then it is refused within a second of processor time`, () => {
      const sut = isPublicPhrase;
      const before = process.cpuUsage();

      const result = sut(text);

      const { user, system } = process.cpuUsage(before);
      assert.equal(result, false);
      assert.ok(user + system < BUDGET_MICROSECONDS);
    });
  }
});

const SEED = 20261222;
const RANDOM_TEXTS = 4000;
const MAX_PIECES = 30;
const VALID_SHARE = 0.5;
const VALID_WORDS = ['a', 'types', 'over', 'v2', '2', "owner's", 'no-any', '\u00e9tat'];
const LETTERS_AND_DIGITS = ['a', 'b', 'Z', '\u00e9', '0', '7', ' ', ' ', "'", '-'];
const ID_LIKE = ['R-1', 'D-9'];
const REGISTER_MARKS = ['.', ',', ':', ';', '(', ')', '[', ']', '\u00b7', '->'];
const PATH_MARKS = ['/', '\\', '~', '@', '_'];
const CONTROLS = ['\t', '\n', '\r', '\u0000', '\u001b', '\u007f', '\u00a0'];
const INVISIBLE = ['\u200b', '\u202e', '\u3164', '\u115f', '\u1160', '\uffa0', '\u0301'];
const ALPHABET = [...LETTERS_AND_DIGITS, ...ID_LIKE, ...REGISTER_MARKS, ...PATH_MARKS, ...CONTROLS, ...INVISIBLE];

function randomText(random) {
  const size = 1 + Math.floor(random() * MAX_PIECES);
  const valid = random() < VALID_SHARE;
  const pieces = Array.from({ length: size }, () => oneOf(valid ? VALID_WORDS : ALPHABET, random));
  return pieces.join(valid ? ' ' : '');
}

const isAllowedCharacter = (character) => !INVISIBLE.includes(character)
  && (/\p{L}/u.test(character) || /\p{Nd}/u.test(character) || ["'", '-', ' '].includes(character));

const isSafeToPublish = (text) => text.length <= 80
  && [...text].every(isAllowedCharacter)
  && !text.startsWith(' ') && !text.endsWith(' ') && !text.includes('  ')
  && !/[RD]-[0-9]/.test(text);

describe('isPublicPhrase, on random texts', () => {
  it('Given random texts, when they are judged, then every accepted one is short, plain and holds no id', () => {
    const random = seeded(SEED);
    const texts = Array.from({ length: RANDOM_TEXTS }, () => randomText(random));
    const sut = isPublicPhrase;

    const result = texts.filter((text) => sut(text));

    assert.deepEqual(result.filter((text) => !isSafeToPublish(text)), []);
    assert.ok(result.length > 0);
    assert.ok(result.length < texts.length);
  });
});
