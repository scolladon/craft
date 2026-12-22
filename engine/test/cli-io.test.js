/**
 * Direct unit tests for the shared cli-io helpers extracted from the
 * config-resolve/init-land/promote-plan mains: isRegularFile, isDirectoryPath,
 * isNonEmptyString, fail, isEntryPoint, and the exit-code constants. Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isRegularFile, isDirectoryPath, isNonEmptyString, fail, isEntryPoint, safeLabel, EXIT_OK, EXIT_ERR } from '../src/cli-io.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';

function withTmp(fn) {
  const tmp = mkdtempSync(join(tmpdir(), 'craft-cli-io-'));
  try {
    return fn(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ─── isRegularFile ────────────────────────────────────────────────────────────

test('Given an existing regular file, when isRegularFile runs, then it returns true', () => {
  const sut = isRegularFile;

  withTmp((tmp) => {
    const filePath = join(tmp, 'file.txt');
    writeFileSync(filePath, '');

    assert.equal(sut(filePath), true);
  });
});

test('Given a directory, when isRegularFile runs, then it returns false', () => {
  const sut = isRegularFile;

  withTmp((tmp) => {
    const dirPath = join(tmp, 'sub');
    mkdirSync(dirPath);

    assert.equal(sut(dirPath), false);
  });
});

test('Given a missing path, when isRegularFile runs, then it returns false', () => {
  const sut = isRegularFile;

  withTmp((tmp) => {
    const missingPath = join(tmp, 'nope.txt');

    assert.equal(sut(missingPath), false);
  });
});

test('Given a symlink to a regular file, when isRegularFile runs, then it returns true', () => {
  const sut = isRegularFile;

  withTmp((tmp) => {
    const filePath = join(tmp, 'file.txt');
    writeFileSync(filePath, '');
    const linkPath = join(tmp, 'link.txt');
    symlinkSync(filePath, linkPath);

    assert.equal(sut(linkPath), true);
  });
});

// ─── fail ──────────────────────────────────────────────────────────────────

test('Given an io double, when fail runs, then it writes the message to stderr and returns EXIT_ERR', () => {
  const sut = fail;
  const io = makeCaptureIo();

  const result = sut(io, 'boom\n');

  assert.equal(result, EXIT_ERR);
  assert.equal(io.stderr.joined(), 'boom\n');
  assert.equal(io.stdout.joined(), '');
});

// ─── isDirectoryPath ──────────────────────────────────────────────────────────

test('Given a directory, when isDirectoryPath runs, then it returns true', () => {
  const sut = isDirectoryPath;

  withTmp((tmp) => {
    const dir = join(tmp, 'd');
    mkdirSync(dir);

    assert.equal(sut(dir), true);
  });
});

test('Given a regular file, when isDirectoryPath runs, then it returns false', () => {
  const sut = isDirectoryPath;

  withTmp((tmp) => {
    const filePath = join(tmp, 'file.txt');
    writeFileSync(filePath, '');

    assert.equal(sut(filePath), false);
  });
});

test('Given a missing path, when isDirectoryPath runs, then it returns false', () => {
  const sut = isDirectoryPath;

  withTmp((tmp) => {
    assert.equal(sut(join(tmp, 'missing')), false);
  });
});

// ─── isNonEmptyString ─────────────────────────────────────────────────────────

test('Given a non-blank string, when isNonEmptyString runs, then it returns true', () => {
  const sut = isNonEmptyString;

  const result = sut('x');

  assert.equal(result, true);
});

test('Given a whitespace-only or empty string, when isNonEmptyString runs, then it returns false', () => {
  const sut = isNonEmptyString;

  const results = [sut('  '), sut('')];

  assert.deepEqual(results, [false, false]);
});

test('Given a non-string value, when isNonEmptyString runs, then it returns false', () => {
  const sut = isNonEmptyString;

  const results = [sut(1), sut(undefined)];

  assert.deepEqual(results, [false, false]);
});

// ─── isEntryPoint ─────────────────────────────────────────────────────────────

const ENGINE_PACKAGE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const MODULE_URL = 'file:///x/m.js';

test('Given an import.meta whose main is true, when isEntryPoint runs, then it returns true', () => {
  const sut = isEntryPoint;

  const result = sut({ main: true, url: MODULE_URL });

  assert.equal(result, true);
});

test('Given an import.meta whose main is false, when isEntryPoint runs, then it returns false', () => {
  const sut = isEntryPoint;

  const result = sut({ main: false, url: MODULE_URL });

  assert.equal(result, false);
});

test('Given an import.meta without a boolean main, when isEntryPoint runs, then it throws an error naming the supported Node range and the running version', () => {
  const sut = isEntryPoint;

  const act = () => sut({ url: MODULE_URL });

  assert.throws(
    act,
    (error) => error.message.includes(ENGINE_PACKAGE.engines.node) && error.message.includes(process.version),
  );
});

// ─── constants ────────────────────────────────────────────────────────────────

test('Given the exit-code constants, when read, then EXIT_OK is 0 and EXIT_ERR is 1', () => {
  assert.equal(EXIT_OK, 0);
  assert.equal(EXIT_ERR, 1);
});

// ─── safeLabel ────────────────────────────────────────────────────────────────

test('Given a value holding C0 and DEL characters, when labelled, then each is hex-escaped', () => {
  const sut = safeLabel;

  const result = sut('a\u001bb\u007fc\u0000');

  assert.equal(result, 'a\\x1bb\\x7fc\\x00');
});

const ESCAPED_BEYOND_ASCII = [
  ['the first C1 control (U+0080)', 'a\u0080b', 'a\\x80b'],
  ['the one-character CSI (U+009B)', 'a\u009bb', 'a\\x9bb'],
  ['the last C1 control (U+009F)', 'a\u009fb', 'a\\x9fb'],
  ['a soft hyphen (U+00AD)', 'a\u00adb', 'a\\xadb'],
  ['an Arabic letter mark (U+061C)', 'a\u061cb', 'a\\u{61c}b'],
  ['a zero-width joiner (U+200D)', 'a\u200db', 'a\\u{200d}b'],
  ['a right-to-left mark (U+200F)', 'a\u200fb', 'a\\u{200f}b'],
  ['a line separator (U+2028)', 'a\u2028b', 'a\\u{2028}b'],
  ['a paragraph separator (U+2029)', 'a\u2029b', 'a\\u{2029}b'],
  ['a right-to-left override (U+202E)', 'a\u202eb', 'a\\u{202e}b'],
  ['a pop directional isolate (U+2069)', 'a\u2069b', 'a\\u{2069}b'],
  ['a language tag (U+E0001)', 'a\u{e0001}b', 'a\\u{e0001}b'],
  ['an Arabic number sign (U+0600)', 'a\u0600b', 'a\\u{600}b'],
  ['an interlinear annotation anchor (U+FFF9)', 'a\ufff9b', 'a\\u{fff9}b'],
  ['a combining grapheme joiner (U+034F)', 'a\u034fb', 'a\\u{34f}b'],
  ['a Hangul filler (U+3164)', 'a\u3164b', 'a\\u{3164}b'],
  ['a variation selector (U+FE0F)', 'a\ufe0fb', 'a\\u{fe0f}b'],
  ['a supplementary variation selector (U+E0101)', 'a\u{e0101}b', 'a\\u{e0101}b'],
];

for (const [label, input, expected] of ESCAPED_BEYOND_ASCII) {
  test(`Given a value holding ${label}, when labelled, then that character is escaped`, () => {
    const sut = safeLabel;

    const result = sut(input);

    assert.equal(result, expected);
  });
}

const PRINTED_AS_IS = [
  ['a tilde (U+007E)', 'a~b'],
  ['a no-break space (U+00A0)', 'a\u00a0b'],
  ['a not sign (U+00AC)', 'a\u00acb'],
  ['a registered sign (U+00AE)', 'a\u00aeb'],
  ['a hair space (U+200A)', 'a\u200ab'],
  ['a narrow no-break space (U+202F)', 'a\u202fb'],
  ['an emoji (U+1F600)', 'a\u{1f600}b'],
  ['a combining acute accent (U+0301)', 'a\u0301b'],
  ['a braille blank (U+2800)', 'a\u2800b'],
];

for (const [label, input] of PRINTED_AS_IS) {
  test(`Given a value holding ${label}, when labelled, then it is returned unchanged`, () => {
    const sut = safeLabel;

    const result = sut(input);

    assert.equal(result, input);
  });
}

test('Given a value holding two unsafe characters, when labelled, then both are escaped', () => {
  const sut = safeLabel;

  const result = sut('\u009b31m\u202e');

  assert.equal(result, '\\x9b31m\\u{202e}');
});

test('Given a non-string value, when labelled, then it is stringified', () => {
  const sut = safeLabel;

  const result = sut(42);

  assert.equal(result, '42');
});
