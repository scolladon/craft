import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REGISTER_HEADER, formatRulingLine, parseRegister, parseRulingLine, sliceRulings } from '../src/rulings.js';

describe('parseRulingLine', () => {
  it('Given a line with empty paths and a statement only, when parsed, then it returns the id, no paths and the statement', () => {
    const sut = parseRulingLine;

    const result = sut('- R-901 [] Keep the parser pure.', 4);

    assert.equal(result.ruling.id, 901);
    assert.equal(result.ruling.line, 4);
    assert.deepEqual(result.ruling.paths, []);
    assert.equal(result.ruling.statement, 'Keep the parser pure');
  });

  it('Given a line with several paths, when parsed, then every path is listed in order', () => {
    const sut = parseRulingLine;

    const result = sut('- R-902 [a/**, b/*.md, c.js] Stated.', 1);

    assert.deepEqual(result.ruling.paths, ['a/**', 'b/*.md', 'c.js']);
  });

  it('Given a line with refused items, when parsed, then the items are split on the item separator', () => {
    const sut = parseRulingLine;

    const result = sut('- R-903 [] Stated. Refused: first option · second option.', 1);

    assert.equal(result.ruling.statement, 'Stated');
    assert.deepEqual(result.ruling.refused, ['first option', 'second option']);
  });

  it('Given a line with an adoption basis, when parsed, then the basis is captured', () => {
    const sut = parseRulingLine;

    const result = sut('- R-904 [] Stated. Adopted: adopted as recommended.', 1);

    assert.equal(result.ruling.adopted, 'adopted as recommended');
  });

  it('Given a superseded line, when parsed, then the status carries the successor and the scope', () => {
    const sut = parseRulingLine;

    const result = sut('- R-905 [] Stated. Superseded by R-906: the retry rule.', 1);

    assert.deepEqual(result.ruling.status, { kind: 'superseded', by: 906, scope: 'the retry rule' });
  });

  it('Given a rejected line, when parsed, then the status carries the reason', () => {
    const sut = parseRulingLine;

    const result = sut('- R-907 [] Stated. Rejected: not worth it.', 1);

    assert.deepEqual(result.ruling.status, { kind: 'rejected', reason: 'not worth it' });
  });

  it('Given a line with every optional segment, when parsed, then all segments are captured', () => {
    const sut = parseRulingLine;

    const result = sut('- R-908 [x/**] Stated. Refused: a · b. Adopted: by review. Superseded by R-909: all of it.', 1);

    assert.deepEqual(result.ruling.refused, ['a', 'b']);
    assert.equal(result.ruling.adopted, 'by review');
    assert.deepEqual(result.ruling.status, { kind: 'superseded', by: 909, scope: 'all of it' });
  });

  it('Given a statement holding dots, semicolons and pipes, when parsed, then the statement is kept whole', () => {
    const sut = parseRulingLine;

    const result = sut('- R-910 [] Use a.b; c | d. Then e.', 1);

    assert.equal(result.ruling.statement, 'Use a.b; c | d. Then e');
  });

  it('Given a superseded line whose scope is a single character, when parsed, then the status carries that scope', () => {
    const sut = parseRulingLine;

    const result = sut('- R-911 [] S. Superseded by R-912: a.', 1);

    assert.deepEqual(result.ruling.status, { kind: 'superseded', by: 912, scope: 'a' });
  });

  it('Given a line with a trade-off and a ruled segment, when parsed, then both are captured and leave the other fields alone', () => {
    const sut = parseRulingLine;

    const result = sut('- R-901 [] S. Refused: a. Trade-off: unread-output -> cut. Ruled: against the recommendation.', 1);

    assert.deepEqual(result.ruling.tradeOff, { key: 'unread-output', pick: 'cut' });
    assert.equal(result.ruling.ruled, 'against');
    assert.equal(result.ruling.adopted, null);
    assert.equal(result.ruling.statement, 'S');
    assert.deepEqual(result.ruling.refused, ['a']);
  });

  const ruledPhrases = [
    ['with the recommendation', 'with'],
    ['no recommendation', 'none'],
  ];
  for (const [phrase, expected] of ruledPhrases) {
    it(`Given a line ruled "${phrase}", when parsed, then the ruled value is ${expected}`, () => {
      const sut = parseRulingLine;

      const result = sut(`- R-901 [] S. Ruled: ${phrase}.`, 1);

      assert.equal(result.ruling.ruled, expected);
    });
  }

  it('Given a line with neither a trade-off nor a ruled segment, when parsed, then both are null', () => {
    const sut = parseRulingLine;

    const result = sut('- R-901 [] S.', 1);

    assert.equal(result.ruling.tradeOff, null);
    assert.equal(result.ruling.ruled, null);
  });

  const longestTerm = 'a'.repeat(40);
  const acceptedTradeOffs = [
    ['a key of 40 characters', longestTerm, 'b'],
    ['a pick of 40 characters', 'a', longestTerm],
    ['digits and hyphens in a term', 'a1-b2', 'c'],
  ];
  for (const [name, key, pick] of acceptedTradeOffs) {
    it(`Given a trade-off with ${name}, when parsed, then the key and the pick are captured`, () => {
      const sut = parseRulingLine;

      const result = sut(`- R-901 [] S. Trade-off: ${key} -> ${pick}.`, 1);

      assert.deepEqual(result.ruling.tradeOff, { key, pick });
    });
  }

  const NOT_A_RULING ='not a ruling line: expected "- R-NNN [paths] statement."';
  const BAD_TRADE_OFF = 'trade-off must be "<key> -> <pick>", both kebab-case, at most 40 characters each';
  const tooLongTerm = 'a'.repeat(41);
  const tradeOffRefusals = [
    ['the trade-off has no arrow', 'a'],
    ['the trade-off has two arrows', 'a -> b -> c'],
    ['the key holds a capital', 'A -> b'],
    ['the pick holds an underscore', 'a -> b_c'],
    ['the key ends with a hyphen', 'a- -> b'],
    ['the key starts with a hyphen', '-a -> b'],
    ['the key holds a double hyphen', 'a--b -> c'],
    ['the pick is empty', 'a -> '],
    ['the key has 41 characters', `${tooLongTerm} -> b`],
    ['the pick has 41 characters', `a -> ${tooLongTerm}`],
  ].map(([name, text]) => [name, `- R-911 [] S. Trade-off: ${text}.`, BAD_TRADE_OFF]);
  const refusals = [
    ...tradeOffRefusals,
    ['the trade-off follows the ruled segment', '- R-911 [] S. Ruled: no recommendation. Trade-off: a -> b.', 'reserved markers are out of order'],
    ['the ruled segment follows the adoption', '- R-911 [] S. Adopted: x. Ruled: no recommendation.', 'reserved markers are out of order'],
    ['the trade-off repeats', '- R-911 [] S. Trade-off: a -> b. Trade-off: a -> b.', 'reserved marker "Trade-off:" repeats'],
    ['the ruled segment repeats', '- R-911 [] S. Ruled: no recommendation. Ruled: no recommendation.', 'reserved marker "Ruled:" repeats'],
    ['ruled and adopted are both present', '- R-911 [] S. Trade-off: a -> b. Ruled: no recommendation. Adopted: x.', 'a ruling cannot be both ruled and adopted'],
    ['the ruled phrase is unknown', '- R-911 [] S. Ruled: maybe.', 'ruled must be "with the recommendation", "against the recommendation" or "no recommendation"'],
    ['the trade-off segment has no terminating dot', '- R-911 [] S. Trade-off: a -> b', 'every segment must end with a dot'],
    ['markers are out of order', '- R-911 [] S. Adopted: x. Refused: a.', 'reserved markers are out of order'],
    ['a marker repeats', '- R-911 [] S. Refused: a. Refused: b.', 'reserved marker "Refused:" repeats'],
    ['superseded and rejected are both present', '- R-911 [] S. Superseded by R-912: x. Rejected: y.', 'a ruling cannot be both superseded and rejected'],
    ['an item is empty', '- R-911 [] S. Refused: a ·  · b.', 'empty refused item'],
    ['an item is blank', '- R-911 [] S. Refused: a ·   · b.', 'empty refused item'],
    ['a marker leads the tail and repeats', '- R-911 []  Refused: a. Refused: b.', 'reserved marker "Refused:" repeats'],
    ['the superseding id is prefixed by junk', '- R-911 [] S. Superseded by R-x912: y.', 'superseded status needs an id and a scope'],
    ['the line is prefixed by junk', 'x - R-911 [] S.', NOT_A_RULING],
    ['the line holds a unicode line separator', '- R-911 [] S.\u2028more', NOT_A_RULING],
    ['a scope is empty', '- R-911 [] S. Superseded by R-912: .', 'superseded status needs an id and a scope'],
    ['a scope is blank', '- R-911 [] S. Superseded by R-912:  .', 'superseded status needs an id and a scope'],
    ['a reason is empty', '- R-911 [] S. Rejected: .', 'empty rejection reason'],
    ['a reason is blank', '- R-911 [] S. Rejected:  .', 'empty rejection reason'],
    ['a basis is empty', '- R-911 [] S. Adopted: .', 'empty adoption basis'],
    ['a basis is blank', '- R-911 [] S. Adopted:  .', 'empty adoption basis'],
    ['the statement is blank', '- R-911 []   .', 'empty statement'],
    ['the statement is empty', '- R-911 []  Refused: a.', 'empty statement'],
    ['the id has fewer than three digits', '- R-12 [] S.', NOT_A_RULING],
    ['the path list is missing', '- R-911 S.', NOT_A_RULING],
    ['the superseding id is malformed', '- R-911 [] S. Superseded by R-x: y.', 'superseded status needs an id and a scope'],
    ['the statement has no terminating dot', '- R-911 [] no dot', 'every segment must end with a dot'],
    ['a refused segment has no terminating dot', '- R-911 [] x. Refused: a', 'every segment must end with a dot'],
    ['the statement lacks its dot before a marker', '- R-911 [] x Refused: a.', 'every segment must end with a dot'],
    ['the statement holds a control character', '- R-911 [] Use \u001b[31mred\u001b[0m.', 'control character in ruling line'],
    ['a path holds a control character', '- R-911 [a\u0007b] S.', 'control character in ruling line'],
    ['a DEL character is present', '- R-911 [] S\u007f.', 'control character in ruling line'],
  ];
  for (const [name, line, message] of refusals) {
    it(`Given a line where ${name}, when parsed, then it returns an error carrying the line number`, () => {
      const sut = parseRulingLine;

      const result = sut(line, 7);

      assert.equal(result.ruling, undefined);
      assert.deepEqual(result.error, { line: 7, message });
    });
  }
});

const SEED = 20240607;
const ALPHABET = ['alpha', 'b.c', 'x;y', 'p|q', 'one two', 'Zed', '42', 'a-b'];
const LCG_MULTIPLIER = 1664525;
const LCG_INCREMENT = 1013904223;
const LCG_MODULUS = 2 ** 32;
const GENERATED_LINES = 200;

function makeRandom(seed) {
  let state = seed;
  return (bound) => {
    state = (state * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
    return Math.floor((state / LCG_MODULUS) * bound);
  };
}

function makeText(random) {
  const words = Array.from({ length: 1 + random(4) }, () => ALPHABET[random(ALPHABET.length)]);
  return words.join(' ');
}

function makeList(random, separator) {
  return Array.from({ length: 1 + random(3) }, () => makeText(random)).join(separator);
}

const TERMS = ['cut', 'unread-output', 'a1-b2', 'fixed-token'];
const PHRASES = ['with the recommendation', 'against the recommendation', 'no recommendation'];

function makeSettlement(random) {
  if (random(2)) return ` Adopted: ${makeText(random)}.`;
  return random(2) ? ` Ruled: ${PHRASES[random(PHRASES.length)]}.` : '';
}

function makeLine(random) {
  const id = String(random(1000)).padStart(3, '0');
  const paths = random(3) === 0 ? '' : makeList(random, ', ').replaceAll(' ', '-');
  const parts = [`- R-${id} [${paths}] ${makeText(random)}.`];
  if (random(2)) parts.push(` Refused: ${makeList(random, ' · ')}.`);
  if (random(2)) parts.push(` Trade-off: ${TERMS[random(TERMS.length)]} -> ${TERMS[random(TERMS.length)]}.`);
  parts.push(makeSettlement(random));
  const status = random(3);
  if (status === 1) parts.push(` Superseded by R-${String(random(1000)).padStart(3, '0')}: ${makeText(random)}.`);
  if (status === 2) parts.push(` Rejected: ${makeText(random)}.`);
  return parts.join('');
}

describe('formatRulingLine', () => {
  it('Given generated valid lines, when each is parsed then formatted, then it round-trips byte-exact', () => {
    const random = makeRandom(SEED);
    const sut = formatRulingLine;

    for (let i = 0; i < GENERATED_LINES; i++) {
      const line = makeLine(random);
      const result = sut(parseRulingLine(line, i + 1).ruling);

      assert.equal(result, line);
    }
  });

  it('Given an id below one hundred, when formatted, then the id is zero-padded to three digits', () => {
    const ruling = parseRulingLine('- R-007 [] S.', 1).ruling;
    const sut = formatRulingLine;

    const result = sut(ruling);

    assert.equal(result, '- R-007 [] S.');
  });
});

describe('parseRegister', () => {
  it('Given the header and two ruling lines, when parsed, then both rulings come back with their file line numbers', () => {
    const content = `${REGISTER_HEADER}- R-901 [] One.\n- R-902 [a/**] Two.\n`;
    const headerLines = REGISTER_HEADER.split('\n').length - 1;
    const sut = parseRegister;

    const result = sut(content);

    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.rulings.map((r) => [r.id, r.line]), [[901, headerLines + 1], [902, headerLines + 2]]);
  });

  it('Given a prose line after the first ruling, when parsed, then it is reported as not a ruling line', () => {
    const content = `${REGISTER_HEADER}- R-901 [] One.\nstray prose\n`;
    const sut = parseRegister;

    const result = sut(content);

    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0].message, /not a ruling line/);
    assert.equal(result.rulings.length, 1);
  });

  it('Given blank lines between rulings, when parsed, then they are ignored', () => {
    const content = `${REGISTER_HEADER}- R-901 [] One.\n\n   \n- R-902 [] Two.\n\n`;
    const sut = parseRegister;

    const result = sut(content);

    assert.deepEqual(result.errors, []);
    assert.equal(result.rulings.length, 2);
  });

  it('Given only the header and intro, when parsed, then the register is valid and empty', () => {
    const sut = parseRegister;

    const result = sut(REGISTER_HEADER);

    assert.deepEqual(result, { rulings: [], errors: [] });
  });

  it('Given a content not starting with the H1, when parsed, then the first line is reported', () => {
    const sut = parseRegister;

    const result = sut('intro\n\n- R-901 [] One.\n');

    assert.deepEqual(result.errors, [{ line: 1, message: 'the register must start with "# Rulings"' }]);
  });

  it('Given a malformed ruling line, when parsed, then the error names its line', () => {
    const content = `${REGISTER_HEADER}- R-12 [] One.\n`;
    const sut = parseRegister;

    const result = sut(content);

    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0].line, REGISTER_HEADER.split('\n').length);
  });
});

describe('REGISTER_HEADER', () => {
  it('Given the constant, when read, then it is the H1 and the intro naming the lint and the doctrine', () => {
    const sut = REGISTER_HEADER;

    assert.ok(sut.startsWith('# Rulings\n\n'));
    assert.ok(sut.includes('`rulings-lint`'));
    assert.ok(sut.includes('`DOCTRINE.md`'));
    assert.ok(sut.endsWith('code.\n\n'));
  });

  it('Given the constant, when read, then it names the new segments and how to veto', () => {
    const sut = REGISTER_HEADER;

    const result = ['`Trade-off: <key> -> <pick>.`', '`Ruled:`', '`Adopted:`', '` Rejected: <reason>.`']
      .filter((segment) => !sut.includes(segment));

    assert.deepEqual(result, []);
  });

  it('Given the committed register, when read, then it starts with the constant', () => {
    const register = readFileSync(new URL('../../docs/contributing/RULINGS.md', import.meta.url), 'utf8');
    const sut = REGISTER_HEADER;

    const result = register.startsWith(sut);

    assert.equal(result, true);
  });
});

describe('sliceRulings', () => {
  const rulings = [
    '- R-901 [src/**] Matches.',
    '- R-902 [docs/**, src/a.js] Also matches. Superseded by R-903: all.',
    '- R-903 [src/**] Rejected one. Rejected: no.',
    '- R-904 [other/**] Misses.',
    '- R-905 [] Pathless.',
  ].map((line, i) => parseRulingLine(line, i + 1).ruling);

  it('Given touched paths, when sliced, then matching rulings come back in id order, superseded and rejected included', () => {
    const sut = sliceRulings;

    const result = sut(rulings, ['src/a.js']);

    assert.deepEqual(result.matched.map((r) => r.id), [901, 902, 903]);
  });

  it('Given a literal path ruling, when a sibling path with the same prefix is touched, then it does not match', () => {
    const sut = sliceRulings;
    const literal = [parseRulingLine('- R-906 [src/a.js] Literal.', 1).ruling];

    const result = sut(literal, ['src/a.jsx', 'src/a', 'xsrc/a.js']);

    assert.deepEqual(result.matched, []);
  });

  it('Given a question-mark pattern, when a path fitting it is touched, then the ruling matches', () => {
    const sut = sliceRulings;
    const wildcard = [parseRulingLine('- R-907 [src/a?.js] Wild.', 1).ruling];

    const result = sut(wildcard, ['src/ab.js']);

    assert.deepEqual(result.matched.map((r) => r.id), [907]);
  });

  it('Given pathless rulings, when sliced, then they are never matched and are counted', () => {
    const sut = sliceRulings;

    const result = sut(rulings, ['src/a.js']);

    assert.equal(result.pathless, 1);
  });

  it('Given duplicate touched paths, when sliced, then the output holds no duplicate', () => {
    const sut = sliceRulings;

    const result = sut(rulings, ['src/a.js', 'src/a.js']);

    assert.deepEqual(result.matched.map((r) => r.id), [901, 902, 903]);
  });

  it('Given a ruling whose only path is a bare wildcard, when any path is touched, then it matches', () => {
    const sut = sliceRulings;
    const everything = [parseRulingLine('- R-908 [**] Everywhere.', 1).ruling];

    const result = sut(everything, ['a.js']);

    assert.deepEqual(result.matched.map((r) => r.id), [908]);
  });

  it('Given no touched path, when sliced, then nothing matches', () => {
    const sut = sliceRulings;

    const result = sut(rulings, []);

    assert.deepEqual(result.matched, []);
  });
});
