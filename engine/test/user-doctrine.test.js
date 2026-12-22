import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { parsePublicRules } from '../src/user-doctrine.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const content = (...lines) => `${lines.join('\n')}\n`;
const parsed = ({ rules = [], refused = [], unplaced = null } = {}) => ({ rules, refused, unplaced });

const PRIVATE = [
  ['a leading blank before the mark', ' PUBLIC: a'],
  ['a list marker before the mark', '- PUBLIC: a'],
  ['a lower-case mark', 'public: a'],
  ['a capitalised mark', 'Public: a'],
  ['a mark with no blank', 'PUBLIC:a'],
  ['a bare mark', 'PUBLIC:'],
  ['a mark inside a fence', content('```', 'PUBLIC: a', '```')],
  ['a mark after an unclosed fence', content('```', 'PUBLIC: a')],
  ['a mark inside a fence on line 1 behind a byte-order mark', content('\ufeff```', 'PUBLIC: a', '```')],
  ['a mark inside a tilde fence whose info string holds a line separator', content('~~~ a\u2028b', 'PUBLIC: a', '~~~')],
];

const REFUSED = [
  ['a mark with nothing after it', 'PUBLIC: '],
  ['a second blank after the mark', 'PUBLIC:  a'],
  ['a trailing blank', 'PUBLIC: a '],
  ['a path', 'PUBLIC: see /srv/x'],
];

// Outside a fence, each of these lines makes the fences after it unplaceable.
const UNPLACEABLE = [
  ['a fence on a bullet line', '- ```'],
  ['a fence on a plus bullet line', '+ ~~~'],
  ['a fence on a star bullet line', '* ```js'],
  ['a fence on a numbered line', '1. ```js'],
  ['a fence on a parenthesis-numbered line', '2) ~~~'],
  ['a fence on a quote line', '> ```'],
  ['a fence on a quote line with no blank', '>```'],
  ['a fence behind two markers', '- - ```'],
  ['a fence behind an indented marker', '  - ```'],
  ['a fence indented 1 column', ' ```'],
  ['a fence indented 3 columns', '   ~~~'],
  ['a fence indented 4 columns', '    ```'],
  ['a tab-indented fence', '\t```'],
  ['a lone carriage return', 'some\rtext'],
];

// A markdown reader shows the mark of each file inside a fenced block; a line-based scan loses count before it.
const FENCED_FOR_A_READER = [
  ['a list item whose fence opens on the marker line', ['1. ```js', '   code', '   ```', '', '```', 'PUBLIC: a', '```'], 1],
  ['an indented code line that looks like a fence', ['text', '', '    ```', '', '```', 'PUBLIC: a', '```'], 3],
  ['a fence line inside an HTML comment', ['<!--', '```', '-->', '', '```', 'PUBLIC: a', '```'], 2],
  ['a list fence left open above a column-0 fence', ['1.  item', '', '    ```', '    code', '', '```', 'PUBLIC: a', '```'], 3],
  ['a lone carriage return before a fence', ['text\r```', 'PUBLIC: a', '```'], 1],
];

describe('parsePublicRules', () => {
  it('Given a marked line, when the file is parsed, then its text is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: types over runtime checks'));

    assert.deepEqual(result, parsed({ rules: ['types over runtime checks'] }));
  });

  it('Given several marked lines among headings and prose, when the file is parsed, then only they are rules, in file order', () => {
    const text = content('# Rules', 'PUBLIC: small functions', 'Some private prose.', '## More', 'PUBLIC: early returns');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, parsed({ rules: ['small functions', 'early returns'] }));
  });

  it('Given a byte-order mark before a marked first line, when the file is parsed, then its text is a rule', () => {
    const sut = parsePublicRules;

    const result = sut('\ufeffPUBLIC: early returns\n');

    assert.deepEqual(result, parsed({ rules: ['early returns'] }));
  });

  for (const [name, text] of PRIVATE) {
    it(`Given ${name}, when the file is parsed, then the line stays private`, () => {
      const sut = parsePublicRules;

      const result = sut(text);

      assert.deepEqual(result, parsed());
    });
  }

  for (const [name, text] of REFUSED) {
    it(`Given ${name}, when the file is parsed, then the line is refused by its number`, () => {
      const sut = parsePublicRules;

      const result = sut(text);

      assert.deepEqual(result, parsed({ refused: [1] }));
    });
  }

  it('Given a refused line below a closed fence, when the file is parsed, then its number counts the fence lines', () => {
    const text = content('# Rules', '```', 'code', '```', 'PUBLIC: see /srv/x');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, parsed({ refused: [5] }));
  });

  it('Given CRLF content, when the file is parsed, then the rule holds no carriage return and is not refused', () => {
    const sut = parsePublicRules;

    const result = sut('# Rules\r\nPUBLIC: early returns\r\n');

    assert.deepEqual(result, parsed({ rules: ['early returns'] }));
  });

  it('Given empty content, when the file is parsed, then nothing is found', () => {
    const sut = parsePublicRules;

    const result = sut('');

    assert.deepEqual(result, parsed());
  });
});

describe('parsePublicRules, where fences cannot be placed', () => {
  for (const [name, line] of UNPLACEABLE) {
    it(`Given ${name} between two marked lines, when the file is parsed, then only the first is a rule`, () => {
      const sut = parsePublicRules;

      const result = sut(content('PUBLIC: first rule', line, 'PUBLIC: second rule'));

      assert.deepEqual(result, parsed({ rules: ['first rule'], unplaced: { from: 2, count: 1 } }));
    });
  }

  for (const [name, lines, from] of FENCED_FOR_A_READER) {
    it(`Given ${name}, when the file is parsed, then the fenced mark is left out`, () => {
      const sut = parsePublicRules;

      const result = sut(content(...lines));

      assert.deepEqual(result, parsed({ unplaced: { from, count: 1 } }));
    });
  }

  it('Given a marked line that holds a lone carriage return, when the file is parsed, then it is left out and not refused', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: a\rb'));

    assert.deepEqual(result, parsed({ unplaced: { from: 1, count: 1 } }));
  });

  it('Given marked lines of every kind below such a line, when the file is parsed, then all are counted and none is refused', () => {
    const text = content('- ```', 'PUBLIC: a', 'PUBLIC: see /srv/x', '```', 'PUBLIC: b', '```');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, parsed({ unplaced: { from: 1, count: 3 } }));
  });

  it('Given no marked line below such a line, when the file is parsed, then nothing is reported', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: a', '- ```', 'code'));

    assert.deepEqual(result, parsed({ rules: ['a'] }));
  });

  it('Given such lines inside a fence that starts at column 0, when the file is parsed, then the fence is placed', () => {
    const text = content('~~~', '- ```', '    ```', '\t```', '<!--', 'PUBLIC: a', '~~~', 'PUBLIC: b');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, parsed({ rules: ['b'] }));
  });

  it('Given lines that may open an HTML block and no fence below them, when the file is parsed, then the marked lines are rules', () => {
    const sut = parsePublicRules;

    const result = sut(content('<!-- a note -->', 'PUBLIC: a', '   <div>', 'PUBLIC: b'));

    assert.deepEqual(result, parsed({ rules: ['a', 'b'] }));
  });

  it('Given a fence below a line that may open an HTML block, when the file is parsed, then the rules stop at the fence', () => {
    const text = content('<div>', 'PUBLIC: first', '```', 'PUBLIC: second', '```', 'PUBLIC: third');
    const sut = parsePublicRules;

    const result = sut(text);

    assert.deepEqual(result, parsed({ rules: ['first'], unplaced: { from: 3, count: 2 } }));
  });

  it('Given a fence above a line that may open an HTML block, when the file is parsed, then the fence is placed', () => {
    const sut = parsePublicRules;

    const result = sut(content('```', 'PUBLIC: a', '```', '<div>', 'PUBLIC: b'));

    assert.deepEqual(result, parsed({ rules: ['b'] }));
  });

  it('Given an angle bracket indented 4 columns above a fence, when the file is parsed, then the fence is placed', () => {
    const sut = parsePublicRules;

    const result = sut(content('    <div>', '```', 'PUBLIC: a', '```', 'PUBLIC: b'));

    assert.deepEqual(result, parsed({ rules: ['b'] }));
  });
});

const SEED = 29;
const RANDOM_FILES = 400;
const MAX_BLOCKS = 12;
const FENCES = ['```', '````', '~~~', '~~~~~'];
const INFOS = ['', 'js', ' text'];

// A block knows what it publishes and whether fences can still be placed after it.
const BLOCKS = [
  (rule) => ({ lines: [`PUBLIC: ${rule}`], marked: 1, rules: [rule] }),
  (rule) => ({ lines: [`PUBLIC: ${rule}`, ''], marked: 1, rules: [rule] }),
  () => ({ lines: ['private prose', ''], marked: 0, rules: [] }),
  () => ({ lines: ['<!-- a note -->'], marked: 0, rules: [], html: true }),
  (rule, random) => ({ lines: [oneOf(UNPLACEABLE, random)[1]], marked: 0, rules: [], unplaceable: true }),
  (rule, random) => {
    const fence = oneOf(FENCES, random);
    const opener = `${fence}${oneOf(INFOS, random)}`;
    return { lines: [opener, `PUBLIC: ${rule}`, '- ```', '<div>', fence], marked: 1, rules: [], fenced: true };
  },
];

function randomFile(random) {
  const length = 1 + Math.floor(random() * MAX_BLOCKS);
  const blocks = Array.from({ length }, (_, index) => oneOf(BLOCKS, random)(`rule ${index}`, random));
  const htmlAt = blocks.findIndex(({ html }) => html === true);
  const isFenceBelowHtml = ({ fenced }, index) => fenced === true && htmlAt !== -1 && index > htmlAt;
  const cutAt = blocks.findIndex((block, index) => block.unplaceable === true || isFenceBelowHtml(block, index));
  const placed = cutAt === -1 ? blocks : blocks.slice(0, cutAt);
  const count = blocks.slice(placed.length).reduce((sum, { marked }) => sum + marked, 0);
  const from = placed.reduce((sum, { lines }) => sum + lines.length, 1);
  return {
    content: content(...blocks.flatMap(({ lines }) => lines)),
    expected: parsed({ rules: placed.flatMap(({ rules }) => rules), unplaced: count === 0 ? null : { from, count } }),
    cutByHtml: cutAt !== -1 && blocks[cutAt].fenced === true,
  };
}

describe('parsePublicRules, on random files built block by block', () => {
  it('Given blocks whose public rules are known by construction, when each file is parsed, then exactly those rules are found', () => {
    const random = seeded(SEED);
    const files = Array.from({ length: RANDOM_FILES }, () => randomFile(random));
    const sut = parsePublicRules;

    const result = files.filter(({ content: text, expected }) => !isDeepStrictEqual(sut(text), expected));

    assert.deepEqual(result, []);
    assert.ok(files.some(({ expected }) => expected.unplaced !== null), 'no file left a marked line out');
    assert.ok(files.some(({ cutByHtml, expected }) => cutByHtml && expected.unplaced !== null), 'no file stopped at a fence below HTML');
    assert.ok(files.some(({ expected }) => expected.unplaced === null && expected.rules.length > 1), 'no file was placed whole');
  });
});
