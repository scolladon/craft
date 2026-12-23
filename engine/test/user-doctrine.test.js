import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { parsePublicRules } from '../src/user-doctrine.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const content = (...lines) => `${lines.join('\n')}\n`;
const parsed = ({ rules = [], refused = [], attached = [], unplaced = null } = {}) => ({ rules, refused, attached, unplaced });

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
  ['a byte-order mark inside the phrase', 'PUBLIC: a\ufeffb'],
];

// A reader hides the mark of each file inside a paragraph, or shows it glued to the line above.
const ATTACHED = [
  ['a prose line', ['Learned on the billing work.', 'PUBLIC: a']],
  ['a heading', ['# Rules', 'PUBLIC: a']],
  ['a private line that follows a blank line', ['', 'a private line', 'PUBLIC: a']],
  ['a comment that opens in the middle of a line', ['Some text <!--', 'PUBLIC: a', '-->']],
  ['a reference definition that opens a title', ['[//]: # (', 'PUBLIC: a', ')']],
  ['a link title that spans lines', ['See [a link](https://x "title', 'PUBLIC: a', '") here.']],
  ['a line that holds a form feed alone', ['Some text <!--', '\f', 'PUBLIC: a', '-->']],
  ['a line that holds a no-break space alone', ['Some text <!--', '\u00a0', 'PUBLIC: a', '-->']],
];

// Outside a fence, each of these lines makes what follows it unplaceable.
const UNPLACEABLE = [
  ['a fence on a bullet line', '- ```'],
  ['a fence on a plus bullet line', '+ ~~~'],
  ['a fence on a star bullet line', '* ```js'],
  ['a fence on a numbered line', '1. ```js'],
  ['a fence on a parenthesis-numbered line', '2) ~~~'],
  ['a fence on a two-digit numbered line', '10. ```'],
  ['a fence on a nine-digit numbered line', '123456789. ```'],
  ['a fence behind a tab and a bullet', '\t- ```'],
  ['a fence behind a bullet and a tab', '-\t```'],
  ['a fence behind a bullet and two blanks', '-  ```'],
  ['a fence on a quote line', '> ```'],
  ['a fence on a quote line with no blank', '>```'],
  ['a fence behind two markers', '- - ```'],
  ['a fence behind an indented marker', '  - ```'],
  ['a fence indented 1 column', ' ```'],
  ['a fence indented 3 columns', '   ~~~'],
  ['a fence indented 4 columns', '    ```'],
  ['a tab-indented fence', '\t```'],
  ['a lone carriage return', 'some\rtext'],
  ['an HTML comment line', '<!-- a note -->'],
  ['an HTML tag line', '<div>'],
  ['an HTML tag indented 3 columns', '   <div>'],
  ['a closing HTML tag', '</div>'],
  ['an upper-case HTML tag', '<DIV>'],
  ['a processing instruction', '<?x'],
  ['an autolink at the start of a line', '<https://example.org>'],
];

// A markdown reader shows the mark of each file inside a fenced block; a line-based scan loses count before it.
const FENCED_FOR_A_READER = [
  ['a list item whose fence opens on the marker line', ['1. ```js', '   code', '   ```', '', '```', 'PUBLIC: a', '```'], 1],
  ['an indented code line that looks like a fence', ['text', '', '    ```', '', '```', 'PUBLIC: a', '```'], 3],
  ['a fence line inside an HTML comment', ['<!--', '```', '-->', '', '```', 'PUBLIC: a', '```'], 1],
  ['a list fence left open above a column-0 fence', ['1.  item', '', '    ```', '    code', '', '```', 'PUBLIC: a', '```'], 3],
  ['a lone carriage return before a fence', ['text\r```', 'PUBLIC: a', '```'], 1],
  ['a fence line inside an indented HTML comment', ['   <!--', '```', '-->', '', '```', 'PUBLIC: a', '```'], 1],
  ['a tilde opener that holds a lone carriage return', ['~~~ a\r~~~', '', '~~~', 'PUBLIC: a', '~~~'], 1],
  ['a fenced line that holds a lone carriage return', ['```', 'code\r```', '', '```', 'PUBLIC: a', '```'], 2],
];

// Each line only looks like one of the unplaceable lines: what follows it can still be placed.
const PLACEABLE = [
  ['a bullet with a two-backtick code span', '- ``x`` is code'],
  ['a bullet with struck text', '- ~~x~~ is struck'],
  ['a ten-digit number before a fence run', '1234567890. ```'],
  ['an angle bracket indented 4 columns', '    <div>'],
  ['an angle bracket in the middle of a line', 'a <div> b'],
];

describe('parsePublicRules', () => {
  it('Given a marked line, when the file is parsed, then its text is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: types over runtime checks'));

    assert.deepEqual(result, parsed({ rules: ['types over runtime checks'] }));
  });

  it('Given marked lines below blank lines among headings and prose, when the file is parsed, then only they are rules, in file order', () => {
    const text = content('# Rules', '', 'PUBLIC: small functions', 'Some private prose.', '', '## More', '', 'PUBLIC: early returns');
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

    const result = sut('# Rules\r\n\r\nPUBLIC: early returns\r\n');

    assert.deepEqual(result, parsed({ rules: ['early returns'] }));
  });

  it('Given empty content, when the file is parsed, then nothing is found', () => {
    const sut = parsePublicRules;

    const result = sut('');

    assert.deepEqual(result, parsed());
  });
});

describe('parsePublicRules, where a paragraph starts', () => {
  for (const [name, lines] of ATTACHED) {
    it(`Given a marked line right below ${name}, when the file is parsed, then it is left out by its number`, () => {
      const sut = parsePublicRules;

      const result = sut(content(...lines));

      assert.deepEqual(result, parsed({ attached: [lines.indexOf('PUBLIC: a') + 1] }));
    });
  }

  it('Given marked lines one below the other, when the file is parsed, then all are rules', () => {
    const sut = parsePublicRules;

    const result = sut(content('a private line', '', 'PUBLIC: a', 'PUBLIC: b', 'PUBLIC: c'));

    assert.deepEqual(result, parsed({ rules: ['a', 'b', 'c'] }));
  });

  it('Given a marked line below a refused one, when the file is parsed, then it is left out and the refused one is refused', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: a', 'PUBLIC: see /srv/x', 'PUBLIC: b'));

    assert.deepEqual(result, parsed({ rules: ['a'], refused: [2], attached: [3] }));
  });

  it('Given a refused line right below a private line, when the file is parsed, then it is refused and not reported twice', () => {
    const sut = parsePublicRules;

    const result = sut(content('a private line', 'PUBLIC: see /srv/x'));

    assert.deepEqual(result, parsed({ refused: [2] }));
  });

  it('Given a marked line below a line of blanks and tabs, when the file is parsed, then it is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('a private line', ' \t', 'PUBLIC: a'));

    assert.deepEqual(result, parsed({ rules: ['a'] }));
  });

  it('Given a marked line right below the end of a fence, when the file is parsed, then it is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('```', 'code', '```', 'PUBLIC: a'));

    assert.deepEqual(result, parsed({ rules: ['a'] }));
  });
});

describe('parsePublicRules, where the file cannot be placed', () => {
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

  for (const [name, line] of PLACEABLE) {
    it(`Given ${name} and a blank line above a marked line, when the file is parsed, then the marked line is a rule`, () => {
      const sut = parsePublicRules;

      const result = sut(content(line, '', 'PUBLIC: a'));

      assert.deepEqual(result, parsed({ rules: ['a'] }));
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

  it('Given marked lines inside and below an HTML comment block, when the file is parsed, then only the one above it is a rule', () => {
    const sut = parsePublicRules;

    const result = sut(content('PUBLIC: a', '<!--', '', 'PUBLIC: b', '', '-->', '', 'PUBLIC: c'));

    assert.deepEqual(result, parsed({ rules: ['a'], unplaced: { from: 2, count: 2 } }));
  });
});

const SEED = 29;
const RANDOM_FILES = 400;
const MAX_BLOCKS = 12;
const FENCES = ['```', '````', '~~~', '~~~~~'];
const INFOS = ['', 'js', ' text'];
const ATTACHED_AT = 1;

// A block knows what it publishes, which of its lines is left out and whether the file can still be placed after it.
const BLOCKS = [
  (rule) => ({ lines: [`PUBLIC: ${rule}`], marked: 1, rules: [rule] }),
  (rule) => ({ lines: [`PUBLIC: ${rule}`, ''], marked: 1, rules: [rule] }),
  () => ({ lines: ['private prose', ''], marked: 0, rules: [] }),
  (rule) => ({ lines: ['a private line', `PUBLIC: ${rule}`, ''], marked: 1, rules: [], attachedAt: ATTACHED_AT }),
  (rule, random) => ({ lines: [oneOf(UNPLACEABLE, random)[1]], marked: 0, rules: [], unplaceable: true }),
  (rule, random) => {
    const fence = oneOf(FENCES, random);
    const opener = `${fence}${oneOf(INFOS, random)}`;
    return { lines: [opener, `PUBLIC: ${rule}`, '- ```', '<div>', fence], marked: 1, rules: [] };
  },
];

const lineCount = (blocks) => blocks.reduce((sum, { lines }) => sum + lines.length, 0);

function randomFile(random) {
  const length = 1 + Math.floor(random() * MAX_BLOCKS);
  const blocks = Array.from({ length }, (_, index) => oneOf(BLOCKS, random)(`rule ${index}`, random));
  const cutAt = blocks.findIndex(({ unplaceable }) => unplaceable === true);
  const placed = cutAt === -1 ? blocks : blocks.slice(0, cutAt);
  const count = blocks.slice(placed.length).reduce((sum, { marked }) => sum + marked, 0);
  const firstLineOf = (index) => lineCount(placed.slice(0, index)) + 1;
  return {
    content: content(...blocks.flatMap(({ lines }) => lines)),
    expected: parsed({
      rules: placed.flatMap(({ rules }) => rules),
      attached: placed.flatMap(({ attachedAt }, index) => (attachedAt === undefined ? [] : [firstLineOf(index) + attachedAt])),
      unplaced: count === 0 ? null : { from: lineCount(placed) + 1, count },
    }),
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
    assert.ok(files.some(({ expected }) => expected.attached.length > 0), 'no file held a marked line below a private line');
    assert.ok(files.some(({ expected }) => expected.unplaced === null && expected.rules.length > 1), 'no file was placed whole');
  });
});
