import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePublicRules } from '../src/user-doctrine.js';

const content = (...lines) => `${lines.join('\n')}\n`;

const PRIVATE = [
  ['a leading blank before the mark', ' PUBLIC: a'],
  ['a list marker before the mark', '- PUBLIC: a'],
  ['a lower-case mark', 'public: a'],
  ['a capitalised mark', 'Public: a'],
  ['a mark with no blank', 'PUBLIC:a'],
  ['a bare mark', 'PUBLIC:'],
  ['a mark after a byte-order mark', '\ufeffPUBLIC: a'],
  ['a mark inside a fence', content('```', 'PUBLIC: a', '```')],
  ['a mark after an unclosed fence', content('```', 'PUBLIC: a')],
];

const REFUSED = [
  ['a mark with nothing after it', 'PUBLIC: '],
  ['a second blank after the mark', 'PUBLIC:  a'],
  ['a trailing blank', 'PUBLIC: a '],
  ['a path', 'PUBLIC: see /srv/x'],
];

describe('parsePublicRules', () => {
  it('Given a marked line, when the file is parsed, then its text is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: types over runtime checks'));

    assert.deepEqual(result, { rules: ['types over runtime checks'], refused: [] });
  });

  it('Given several marked lines among headings and prose, when the file is parsed, then only they are rules, in file order', () => {
    const text = content('# Rules', 'PUBLIC: small functions', 'Some private prose.', '## More', 'PUBLIC: early returns');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, { rules: ['small functions', 'early returns'], refused: [] });
  });

  for (const [name, text] of PRIVATE) {
    it(`Given ${name}, when the file is parsed, then the line stays private`, () => {
      const sut = parsePublicRules;

      const result = sut(text);

      assert.deepEqual(result, { rules: [], refused: [] });
    });
  }

  for (const [name, text] of REFUSED) {
    it(`Given ${name}, when the file is parsed, then the line is refused by its number`, () => {
      const sut = parsePublicRules;

      const result = sut(text);

      assert.deepEqual(result, { rules: [], refused: [1] });
    });
  }

  it('Given a refused line below a closed fence, when the file is parsed, then its number counts the fence lines', () => {
    const text = content('# Rules', '```', 'code', '```', 'PUBLIC: see /srv/x');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, { rules: [], refused: [5] });
  });

  it('Given CRLF content, when the file is parsed, then the rule holds no carriage return and is not refused', () => {
    const sut = parsePublicRules;

    const result = sut('# Rules\r\nPUBLIC: early returns\r\n');

    assert.deepEqual(result, { rules: ['early returns'], refused: [] });
  });

  it('Given empty content, when the file is parsed, then both lists are empty', () => {
    const sut = parsePublicRules;

    const result = sut('');

    assert.deepEqual(result, { rules: [], refused: [] });
  });
});
