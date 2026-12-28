import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { main as doctrineLint } from '../src/doctrine-lint-main.js';
import { parseDoctrine } from '../src/doctrine.js';
import {
  duePromotions, missingCounterCases, parseBasis, precedentFindings, precedentIndex, unqualifiedEntries,
} from '../src/precedents.js';
import { MAX_PUBLIC_PHRASE_LENGTH } from '../src/public-phrase.js';
import { formatRulingLine, parseRegister } from '../src/rulings.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';
import { oneOf, seeded } from '../test-helpers/seeded-random.js';

const parse = (...lines) => parseRegister('# Rulings\n\n' + lines.join('\n') + '\n').rulings;

describe('parseBasis', () => {
  const single = [
    ['a bare ruling', 'R-936', 'ruling', 936],
    ['a precedent', 'PRECEDENT(R-901)', 'precedent', 901],
    ['a bare ruling of four digits', 'R-1234', 'ruling', 1234],
    ['a precedent of four digits', 'PRECEDENT(R-1234)', 'precedent', 1234],
    ['a doctrine entry', 'DOCTRINE(D-91)', 'doctrine', 91],
    ['a principle', 'PRINCIPLE(YAGNI and KISS)', 'principle', 'YAGNI and KISS'],
    ['a pattern', 'PATTERN(engine/src/rulings.js)', 'pattern', 'engine/src/rulings.js'],
    ['a brief', 'BRIEF(measurable from now on)', 'brief', 'measurable from now on'],
    ['a reference', 'REFERENCE(a pinned row)', 'reference', 'a pinned row'],
    ['a free text padded with spaces', 'BRIEF( x )', 'brief', ' x '],
    ['a reason holding a comma', 'no trade-off: same output, fewer lines', 'none', 'same output, fewer lines'],
    ['a reason of one character', 'no trade-off: x', 'none', 'x'],
    ['an owner phrase', 'OWNER(types over runtime checks)', 'owner', 'types over runtime checks'],
  ];
  for (const [name, text, kind, ref] of single) {
    it(`Given ${name}, when the basis is parsed, then it is one ${kind} basis`, () => {
      const sut = parseBasis;

      const result = sut(text);

      assert.deepEqual(result, [{ kind, ref }]);
    });
  }

  it('Given an unclosed token of 100000 characters, when the basis is parsed, then it is refused within a second of processor time', () => {
    const UNCLOSED_LENGTH = 100000;
    const BUDGET_MICROSECONDS = 1000000;
    const text = `BRIEF(${'a'.repeat(UNCLOSED_LENGTH)}`;
    const sut = parseBasis;
    const before = process.cpuUsage();

    const result = sut(text);

    const { user, system } = process.cpuUsage(before);
    assert.equal(result, null);
    assert.ok(user + system < BUDGET_MICROSECONDS);
  });

  it('Given two tokens, when the basis is parsed, then both are returned in order', () => {
    const sut = parseBasis;

    const result = sut('R-936, DOCTRINE(D-91)');

    assert.deepEqual(result, [{ kind: 'ruling', ref: 936 }, { kind: 'doctrine', ref: 91 }]);
  });

  it('Given an owner token and a doctrine token, when the basis is parsed, then both are returned in order', () => {
    const sut = parseBasis;

    const result = sut('OWNER(no-any), DOCTRINE(D-91)');

    assert.deepEqual(result, [{ kind: 'owner', ref: 'no-any' }, { kind: 'doctrine', ref: 91 }]);
  });

  const refused = [
    'PRINCIPLE(YAGNI, KISS)', 'PRINCIPLE(a (b))', 'PRINCIPLE()', 'PRINCIPLE( )', 'OTHER(x)', 'R-12',
    'xR-936', 'R-936x', 'xPRECEDENT(R-901)', 'PRECEDENT(R-901)x', 'PRECEDENT(R-12)', 'xDOCTRINE(D-91)',
    'DOCTRINE(D-91)x', 'DOCTRINE(D-)', 'xPRINCIPLE(a)', 'PRINCIPLE(a)x', 'xPATTERN(a)', 'PATTERN(a)x',
    'xBRIEF(a)', 'BRIEF(a)x', 'R-936,DOCTRINE(D-91)', 'R-936, ', 'no trade-off', 'no trade-off: ',
    'PATTERN(/abs/x.js)', 'PATTERN(~/x.js)', 'PATTERN(../x.js)', 'PATTERN(a/../x.js)', 'PATTERN(a//x.js)',
    'PATTERN(a/./x.js)', 'PATTERN(a x.js)', 'PATTERN(a[0].js)',
    'no trade-off:  ', 'so no trade-off: x', 'R-936, no trade-off: x',
    'r-936', 'PRECEDENT(r-901)', 'precedent(R-901)', 'doctrine(D-91)', 'principle(a)', 'no trade-off: x\ny',
    'OWNER()', 'OWNER( )', 'OWNER( a)', 'OWNER(a )', 'OWNER(a, b)', 'OWNER(a (b))', 'OWNER(R-123 says)',
    'OWNER(notes.md)', 'OWNER(a: b)', `OWNER(${'a'.repeat(81)})`, 'xOWNER(a)', 'OWNER(a)x', 'owner(a)',
    'REFERENCE()', 'REFERENCE( )', 'REFERENCE(a, b)', 'REFERENCE(a (b))', 'xREFERENCE(a)', 'REFERENCE(a)x',
    'reference(a)',
  ];
  for (const text of refused) {
    it(`Given the text ${JSON.stringify(text)}, when the basis is parsed, then it is refused`, () => {
      const sut = parseBasis;

      const result = sut(text);

      assert.equal(result, null);
    });
  }
});

const NEEDS_DECIDER = 'a ruling in the new form needs "Ruled:" or "Adopted:"';
const OUTSIDE_GRAMMAR = 'adoption basis is outside the grammar';
const NONE_WITH_TRADE_OFF = '"no trade-off" takes no "Trade-off:" segment';
const NEEDS_TRADE_OFF = 'a ruling in the new form needs a "Trade-off:" segment';

const OPENER = '- R-901 [] Opens the form. Trade-off: opening-key -> first. Ruled: with the recommendation.';

describe('precedentFindings, the new form', () => {
  it('Given a register without a trade-off or a ruled segment, when checked, then nothing is found', () => {
    const rulings = parse('- R-901 [] First.', '- R-902 [] Second. Adopted: anything.');
    const sut = precedentFindings;

    const result = sut(rulings);

    assert.deepEqual(result, []);
  });

  it('Given old lines around a new one, when checked, then only the later old line is reported', () => {
    const rulings = parse('- R-900 [] Before.', OPENER, '- R-902 [] After.');
    const sut = precedentFindings;

    const result = sut(rulings);

    assert.deepEqual(result, [{ line: 5, message: NEEDS_DECIDER }]);
  });

  const firstLines = [
    ['a trade-off alone', '- R-901 [] First. Trade-off: a-key -> b-pick.', NEEDS_DECIDER],
    ['a ruled segment alone', '- R-901 [] First. Ruled: no recommendation.', NEEDS_TRADE_OFF],
  ];
  for (const [name, line, message] of firstLines) {
    it(`Given a first line with ${name}, when checked, then that line starts the new form`, () => {
      const rulings = parse(line);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, [{ line: 3, message }]);
    });
  }

  const reported = [
    ['neither ruled nor adopted', 'Trade-off: a-key -> b-pick.', NEEDS_DECIDER],
    ['a basis outside the grammar', 'Adopted: because.', OUTSIDE_GRAMMAR],
    ['a basis outside the grammar and a trade-off', 'Trade-off: a-key -> b-pick. Adopted: because.', OUTSIDE_GRAMMAR],
    ['no trade-off beside a trade-off', 'Trade-off: a-key -> b-pick. Adopted: no trade-off: same output.', NONE_WITH_TRADE_OFF],
    ['a basis without a trade-off', 'Adopted: BRIEF(a).', NEEDS_TRADE_OFF],
    ['an owner basis holding a path', 'Trade-off: a-key -> b-pick. Adopted: OWNER(see /srv/x).', OUTSIDE_GRAMMAR],
  ];
  for (const [name, segments, message] of reported) {
    it(`Given a later line with ${name}, when checked, then it reports: ${message}`, () => {
      const rulings = parse(OPENER, `- R-902 [] Later. ${segments}`);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, [{ line: 4, message }]);
    });
  }

  const clean = [
    ['no trade-off without a trade-off segment', 'Adopted: no trade-off: same output.'],
    ['a basis with a trade-off', 'Trade-off: a-key -> b-pick. Adopted: BRIEF(a).'],
  ];
  for (const [name, segments] of clean) {
    it(`Given a later line with ${name}, when checked, then nothing is found`, () => {
      const rulings = parse(OPENER, `- R-902 [] Later. ${segments}`);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, []);
    });
  }
});

const OWNER = 'Ruled: with the recommendation.';
const ON_PRECEDENT = 'Adopted: PRECEDENT(R-901).';

const keyed = (id, tail = OWNER, tradeOff = 'a-key -> x-pick') => `- R-${id} [] Line. Trade-off: ${tradeOff}. ${tail}`;
const keyless = (id) => `- R-${id} [] Line.`;
const undecided = (id) => `- R-${id} [] Line. Trade-off: a-key -> x-pick.`;
const citing = (ref, tradeOff) => keyed(905, `Adopted: PRECEDENT(R-${ref}).`, tradeOff);
const opposing = (id, status = '') => keyed(id, `${OWNER}${status}`, 'a-key -> y-pick');

describe('precedentFindings, a precedent citation', () => {
  const reported = [
    ['the line cites itself', [citing(905)], 'PRECEDENT(R-905) is not an earlier ruling'],
    ['the target is a later line on another key', [citing(906), keyed(906, OWNER, 'b-key -> x-pick')], 'PRECEDENT(R-906) is not an earlier ruling'],
    ['the target has another key', [keyed(901, OWNER, 'b-key -> x-pick'), citing(901)], 'PRECEDENT(R-901) has another trade-off'],
    ['the target has another pick', [opposing(901), citing(901)], 'PRECEDENT(R-901) has another trade-off'],
    ['the target has no key', [keyless(901), citing(901)], 'PRECEDENT(R-901) has another trade-off'],
    ['the target has another pick and rests on a doctrine entry', [keyed(901, 'Adopted: DOCTRINE(D-91).', 'a-key -> y-pick'), citing(901)], 'PRECEDENT(R-901) has another trade-off'],
    ['the target rests only on a precedent', [keyed(901), keyed(902, ON_PRECEDENT), citing(902)], 'PRECEDENT(R-902) rests only on a precedent or a doctrine entry'],
    ['the target rests only on a doctrine entry', [keyed(902, 'Adopted: DOCTRINE(D-91).'), citing(902)], 'PRECEDENT(R-902) rests only on a precedent or a doctrine entry'],
    ['the target rests on a precedent and a doctrine entry, and was superseded', [keyed(901), keyed(902, 'Adopted: PRECEDENT(R-901), DOCTRINE(D-91). Superseded by R-903: all.'), citing(902)], 'PRECEDENT(R-902) rests only on a precedent or a doctrine entry'],
    ['the target was superseded before the line', [keyed(901, `${OWNER} Superseded by R-903: all.`), citing(901)], 'PRECEDENT(R-901) was already superseded'],
    ['the line itself supersedes the target', [keyed(901, `${OWNER} Superseded by R-905: all.`), citing(901)], 'PRECEDENT(R-901) was already superseded'],
    ['the target was superseded and the pick is contested', [keyed(901, `${OWNER} Superseded by R-903: all.`), opposing(902), citing(901)], 'PRECEDENT(R-901) was already superseded'],
    ['an earlier line has another pick', [keyed(901), opposing(902), citing(901)], 'PRECEDENT(R-901) is contested by R-902'],
    ['the opposing line is superseded only after the line', [keyed(901), opposing(902, ' Superseded by R-906: all.'), citing(901)], 'PRECEDENT(R-901) is contested by R-902'],
    ['the opposing line is superseded later and a line in between belongs to another chain', [keyed(901), opposing(902, ' Superseded by R-907: all.'), keyed(903, `${OWNER} Superseded by R-908: all.`, 'b-key -> z-pick'), citing(901)], 'PRECEDENT(R-901) is contested by R-902'],
    ['the opposing line is live and a superseded line lies between it and the citing one', [keyed(901), opposing(902), keyed(903, `${OWNER} Superseded by R-908: all.`, 'b-key -> z-pick'), citing(901)], 'PRECEDENT(R-901) is contested by R-902'],
    ['the opposing line shares its later superseder with an older line only', [keyed(901, `${OWNER} Superseded by R-907: all.`), opposing(902, ' Superseded by R-907: all.'), citing(901)], 'PRECEDENT(R-901) is contested by R-902'],
    ['the opposing line shares its later superseder with a line written after the citing one', [keyed(901), opposing(902, ' Superseded by R-907: all.'), citing(901), keyed(906, `${OWNER} Superseded by R-907: all.`)], 'PRECEDENT(R-901) is contested by R-902'],
  ];
  for (const [name, lines, message] of reported) {
    it(`Given ${name}, when checked, then it reports: ${message}`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, [{ line: 3 + lines.findIndex((line) => line.startsWith('- R-905 ')), message }]);
    });
  }

  const faultyTargets = [
    ['names no decider', undecided(901), NEEDS_DECIDER],
    ['has a basis outside the grammar', keyed(901, 'Adopted: because.'), OUTSIDE_GRAMMAR],
  ];
  for (const [name, target, formMessage] of faultyTargets) {
    it(`Given a target that ${name}, when checked, then it does not count as a precedent`, () => {
      const rulings = parse(target, citing(901));
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, [
        { line: 3, message: formMessage },
        { line: 4, message: 'PRECEDENT(R-901) rests only on a precedent or a doctrine entry' },
      ]);
    });
  }

  const clean = [
    ['the target was ruled by the owner', [keyed(901), citing(901)]],
    ['the target was adopted on an owner phrase', [keyed(901, 'Adopted: OWNER(types over runtime checks).'), citing(901)]],
    ['the target was adopted on a pinned row of the reference', [keyed(901, 'Adopted: REFERENCE(a pinned row).'), citing(901)]],
    ['an opposing line carries the id of the citing line', [keyed(901), citing(901), opposing(905)]],
    ['the target rests on a precedent and a principle', [keyed(901), keyed(902, 'Adopted: PRECEDENT(R-901), PRINCIPLE(a).'), citing(902)]],
    ['the target is superseded only after the line', [keyed(901, `${OWNER} Superseded by R-906: all.`), citing(901)]],
    ['the target was vetoed', [keyed(901, `${OWNER} Rejected: no.`), citing(901)]],
    ['the opposing line was vetoed', [keyed(901), opposing(902, ' Rejected: no.'), citing(901)]],
    ['the opposing line was superseded before the line', [keyed(901), opposing(902, ' Superseded by R-903: all.'), citing(901)]],
    ['the opposing line was superseded by the target, and both were re-pointed to a later reversal', [opposing(902, ' Superseded by R-907: all.'), keyed(903, `${OWNER} Superseded by R-907: all.`), citing(903)]],
    ['the opposing line was superseded by the citing line, and both were re-pointed to a later reversal', [keyed(901), opposing(902, ' Superseded by R-907: all.'), keyed(905, `${ON_PRECEDENT} Superseded by R-907: all.`)]],
    ['the opposing line is later than the line', [keyed(901), citing(901), opposing(906)]],
    ['an earlier line has another pick on another key', [keyed(901), keyed(902, OWNER, 'b-key -> y-pick'), citing(901)]],
    ['the target has no line', [citing(901)]],
  ];
  for (const [name, lines] of clean) {
    it(`Given ${name}, when the citation is checked, then nothing is found`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, []);
    });
  }
});

describe('precedentFindings, a bare ruling reference', () => {
  it('Given a bare reference to a line with the same key and pick, when checked, then it asks for a precedent', () => {
    const rulings = parse(keyed(901), keyed(905, 'Adopted: R-901.'));
    const sut = precedentFindings;

    const result = sut(rulings);

    assert.deepEqual(result, [{ line: 4, message: 'R-901 has the same key: write PRECEDENT(R-901)' }]);
  });

  it('Given a bare reference to a line with the same key and another pick, when checked, then it says the line cannot be a basis', () => {
    const rulings = parse(keyed(901), keyed(905, 'Adopted: R-901.', 'a-key -> y-pick'));
    const sut = precedentFindings;

    const result = sut(rulings);

    assert.deepEqual(result, [{ line: 4, message: 'R-901 has the same key and another pick: it cannot be a basis' }]);
  });

  const clean = [
    ['a line with another key', [keyed(901), keyed(905, 'Adopted: R-901.', 'b-key -> x-pick')]],
    ['a line without a key', [keyless(901), keyed(905, 'Adopted: R-901.')]],
    ['a line without a key, from a line without one', [keyless(901), '- R-905 [] Line. Adopted: R-901.']],
    ['a line that does not exist', [keyed(905, 'Adopted: R-901.')]],
  ];
  for (const [name, lines] of clean) {
    it(`Given a bare reference to ${name}, when checked, then nothing is found`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, []);
    });
  }
});

const UNCAPPED = 100;
const VETO = `${OWNER} Rejected: no.`;
const SUPERSEDED = `${OWNER} Superseded by R-999: all.`;
const pickOf = (pick, ids, vetoed = false) => ({ pick, vetoed, ids });
const entryOf = (key, contested, ...picks) => ({ key, contested, picks });

describe('precedentIndex, grouping', () => {
  const cases = [
    ['no keyed line', [keyless(901)], []],
    ['two live lines on one key and pick', [keyed(901), keyed(902)], [entryOf('a-key', false, pickOf('x-pick', [901, 902]))]],
    ['two live picks on one key', [opposing(901), keyed(902)], [entryOf('a-key', true, pickOf('y-pick', [901]), pickOf('x-pick', [902]))]],
    ['one vetoed line alone', [keyed(901, VETO)], [entryOf('a-key', true, pickOf('x-pick', [901], true))]],
    ['a vetoed line before a live line on one pick', [keyed(901, VETO), keyed(902)], [entryOf('a-key', true, pickOf('x-pick', [902]), pickOf('x-pick', [901], true))]],
    ['a superseded line beside a live one', [opposing(901, ' Superseded by R-999: all.'), keyed(902)], [entryOf('a-key', false, pickOf('x-pick', [902]))]],
    ['only superseded lines on a key', [keyed(901, SUPERSEDED)], []],
  ];
  for (const [name, lines, entries] of cases) {
    it(`Given ${name}, when the index is built, then the entries follow the live and vetoed lines`, () => {
      const rulings = parse(...lines);
      const sut = precedentIndex;

      const result = sut(rulings, UNCAPPED);

      assert.deepEqual(result, { entries, older: 0 });
    });
  }
});

const onPrecedent = (id) => keyed(id, ON_PRECEDENT);

describe('precedentIndex, the ids of a pick', () => {
  const cases = [
    ['three live lines on one pick', [keyed(901), keyed(902), keyed(903)], [901, 902, 903]],
    ['four live lines on one pick', [keyed(901), keyed(902), keyed(903), keyed(904)], [901, 902, 903]],
    ['three derived lines before a ruled one', [onPrecedent(901), onPrecedent(902), onPrecedent(903), keyed(904)], [904, 901, 902]],
    ['independent and derived lines mixed', [keyed(901), onPrecedent(902), keyed(903)], [901, 903, 902]],
    ['four vetoed lines on one pick, a derived one first', [keyed(901, `${ON_PRECEDENT} Rejected: no.`), keyed(902, VETO), keyed(903, VETO), keyed(904, VETO)], [902, 903, 904]],
  ];
  for (const [name, lines, ids] of cases) {
    it(`Given ${name}, when the index is built, then three ids are listed, independent ones first`, () => {
      const rulings = parse(...lines);
      const sut = precedentIndex;

      const result = sut(rulings, UNCAPPED);

      assert.deepEqual(result.entries[0].picks[0].ids, ids);
    });
  }
});

const onKey = (id, key) => keyed(id, OWNER, `${key} -> x-pick`);

describe('precedentIndex, key order and cap', () => {
  const lines = [onKey(901, 'a-key'), onKey(902, 'b-key'), onKey(903, 'c-key'), onKey(904, 'a-key')];
  const keysOf = ({ entries }) => entries.map(({ key }) => key);

  it('Given a key reused after its three listed lines, when the index is built, then it comes before a key used in between', () => {
    const reused = [onKey(901, 'a-key'), onKey(902, 'a-key'), onKey(903, 'a-key'), onKey(904, 'b-key'), onKey(905, 'a-key')];
    const rulings = parse(...reused);
    const sut = precedentIndex;

    const result = sut(rulings, 1);

    assert.deepEqual([keysOf(result), result.older], [['a-key'], 1]);
  });

  it('Given keys used at different times, when the index is built, then the key used last comes first', () => {
    const rulings = parse(...lines);
    const sut = precedentIndex;

    const result = sut(rulings, UNCAPPED);

    assert.deepEqual(keysOf(result), ['a-key', 'c-key', 'b-key']);
  });

  const caps = [
    ['as many keys as the cap', 3, ['a-key', 'c-key', 'b-key'], 0],
    ['one key more than the cap', 2, ['a-key', 'c-key'], 1],
    ['fewer keys than the cap', 4, ['a-key', 'c-key', 'b-key'], 0],
  ];
  for (const [name, max, keys, older] of caps) {
    it(`Given ${name}, when the index is built, then ${older} older keys are counted`, () => {
      const rulings = parse(...lines);
      const sut = precedentIndex;

      const result = sut(rulings, max);

      assert.deepEqual([keysOf(result), result.older], [keys, older]);
    });
  }
});

const entryOn = (evidence, overrides = {}) =>
  ({ id: 1, evidence, tested: [], counterCases: [], withdrawn: false, ...overrides });
const against = (id) => keyed(id, 'Ruled: against the recommendation.');
const unrecommended = (id) => keyed(id, 'Ruled: no recommendation.');
const onPrinciple = (id, status = '') => keyed(id, `Adopted: PRINCIPLE(YAGNI).${status}`);
const onOwnerPhrase = (id) => keyed(id, 'Adopted: OWNER(types over runtime checks).');
const idsIn = (lines) => parse(...lines).map(({ id }) => String(id));

describe('unqualifiedEntries, lines on one key and pick', () => {
  const unbacked = [
    ['one line ruled with the recommendation', [keyed(901)]],
    ['one line ruled with no recommendation', [unrecommended(901)]],
    ['an owner line and a line adopted on a precedent only', [keyed(901), onPrecedent(902)]],
    ['five lines adopted on a principle', [901, 902, 903, 904, 905].map((id) => onPrinciple(id))],
    ['five lines adopted on an owner phrase', [901, 902, 903, 904, 905].map((id) => onOwnerPhrase(id))],
  ];
  const backed = [
    ['one line ruled against the recommendation', [against(901)]],
    ['an owner line and a line adopted on a precedent and a principle', [keyed(901), keyed(902, 'Adopted: PRECEDENT(R-901), PRINCIPLE(YAGNI).')]],
    ['an owner line and a rejected line adopted on a principle', [keyed(901), onPrinciple(902, ' Rejected: no.')]],
  ];
  for (const [name, lines] of unbacked) {
    it(`Given ${name}, when the entry is judged, then it is reported`, () => {
      const rulings = parse(...lines);
      const entry = entryOn(idsIn(lines));
      const sut = unqualifiedEntries;

      const result = sut(rulings, [entry]);

      assert.deepEqual(result, [entry]);
    });

    it(`Given ${name} and a withdrawn entry, when the entry is judged, then it is not reported`, () => {
      const rulings = parse(...lines);
      const entry = entryOn(idsIn(lines), { withdrawn: true });
      const sut = unqualifiedEntries;

      const result = sut(rulings, [entry]);

      assert.deepEqual(result, []);
    });
  }
  for (const [name, lines] of backed) {
    it(`Given ${name}, when the entry is judged, then it is not reported`, () => {
      const rulings = parse(...lines);
      const sut = unqualifiedEntries;

      const result = sut(rulings, [entryOn(idsIn(lines))]);

      assert.deepEqual(result, []);
    });
  }

  it('Given evidence naming no register line, when the entry is judged, then it is not reported', () => {
    const rulings = parse(keyed(901));
    const sut = unqualifiedEntries;

    const result = sut(rulings, [entryOn(['902'])]);

    assert.deepEqual(result, []);
  });

  it('Given an owner ruling cited only as a counter-case, when the entry is judged, then it is reported', () => {
    const rulings = parse(against(901), onPrinciple(902));
    const entry = entryOn(['902'], { counterCases: ['901'] });
    const sut = unqualifiedEntries;

    const result = sut(rulings, [entry]);

    assert.deepEqual(result, [entry]);
  });
});

const supersededBy = (by) => ` Superseded by R-${by}: all.`;
const oldOwner = (id, status = '') => `${keyless(id)}${status}`;
const oldAdopted = (id, status = '') => `- R-${id} [] Line. Adopted: x.${status}`;
const formerAgainst = (tradeOff) =>
  keyed(901, `Ruled: against the recommendation.${supersededBy(902)}`, tradeOff);

describe('unqualifiedEntries, mixed evidence and inherited lines', () => {
  const cases = [
    ['one old line without an adoption', [oldOwner(901)], ['901'], false],
    ['one old adopted line', [oldAdopted(901)], ['901'], true],
    ['an old adopted line and a keyed owner line', [oldAdopted(901), keyed(902)], ['901', '902'], false],
    ['an against ruling inherited by a line on a precedent only', [formerAgainst(), onPrecedent(902)], ['902'], false],
    ['an against ruling superseded by its own id, below the heir of a line with that id', [keyed(902, `Ruled: against the recommendation.${supersededBy(902)}`), onPrinciple(902, supersededBy(903)), onPrinciple(903)], ['903'], true],
    ['an old adopted line superseding an old owner line', [oldOwner(901, supersededBy(902)), oldAdopted(902)], ['902'], false],
    ['an old adopted line two supersessions after an old owner line', [oldOwner(901, supersededBy(902)), oldAdopted(902, supersededBy(903)), oldAdopted(903)], ['903'], false],
    ['an old adopted line beside an owner line superseded by another ruling', [oldOwner(901, supersededBy(903)), oldAdopted(902)], ['902'], true],
    ['an old adopted line superseding a keyed owner line', [formerAgainst(), oldAdopted(902)], ['902'], true],
    ['a keyed adopted line superseding an old owner line with no key', [oldOwner(901, supersededBy(902)), onPrinciple(902)], ['902'], true],
    ['a keyed owner line superseding an old owner line with no key', [oldOwner(901, supersededBy(902)), keyed(902)], ['902'], false],
    ['a keyed line with neither a ruling nor an adoption beside a line on a principle', [undecided(901), onPrinciple(902)], ['901', '902'], true],
    ['a keyed adopted line superseding an against ruling on its key and pick', [formerAgainst(), onPrinciple(902)], ['902'], false],
    ['a keyed adopted line superseding an against ruling on another pick', [formerAgainst('a-key -> y-pick'), onPrinciple(902)], ['902'], true],
    ['a keyed adopted line superseding an against ruling on another key', [formerAgainst('b-key -> x-pick'), onPrinciple(902)], ['902'], true],
    ['two lines superseding each other, the lower one cited', [oldAdopted(901, supersededBy(902)), oldOwner(902, supersededBy(901))], ['901'], true],
    ['two lines superseding each other, both cited', [oldAdopted(901, supersededBy(902)), oldOwner(902, supersededBy(901))], ['901', '902'], false],
    ['a line superseding itself', [oldOwner(901, supersededBy(901))], ['901'], false],
    ['an owner line cited beside its heir on a precedent only, counted once', [keyed(901, `${OWNER}${supersededBy(902)}`), onPrecedent(902)], ['901', '902'], true],
  ];
  for (const [name, lines, evidence, isReported] of cases) {
    it(`Given ${name}, when the entry is judged, then reported is ${isReported}`, () => {
      const rulings = parse(...lines);
      const entry = entryOn(evidence);
      const sut = unqualifiedEntries;

      const result = sut(rulings, [entry]);

      assert.deepEqual(result, isReported ? [entry] : []);
    });
  }
});

const marked = (id, ref, overrides = {}) => entryOn([ref], { id, tested: [ref], ...overrides });
const unmarked = (id, ref) => entryOn([ref], { id });
const againstOnB = (id) => keyed(id, 'Ruled: against the recommendation.', 'b-key -> x-pick');

describe('unqualifiedEntries, the tested mark', () => {
  const cases = [
    ['a with ruling marked tested', [keyed(901)], [marked(1, '901')], []],
    ['a ruling with no recommendation marked tested', [unrecommended(901)], [marked(1, '901')], []],
    ['an adopted line marked tested', [onPrinciple(901)], [marked(1, '901')], [1]],
    ['a marked adopted line that inherits from an owner ruling', [keyed(901, `${OWNER}${supersededBy(902)}`), onPrecedent(902)], [marked(1, '902')], []],
    ['a mark on an id with no line beside a with ruling', [keyed(901)], [entryOn(['901', '999'], { tested: ['999'] })], [1]],
    ['an unmarked with ruling beside a marked adopted line', [keyed(901), onPrecedent(902)], [entryOn(['901', '902'], { tested: ['902'] })], [1]],
    ['an unmarked against ruling beside a marked adopted line, in the first marked entry', [against(901), onPrecedent(902)], [entryOn(['901', '902'], { tested: ['902'] })], [1]],
    ['an unmarked against entry after a marked one', [keyed(901), againstOnB(902)], [marked(1, '901'), unmarked(2, '902')], [2]],
    ['an unmarked against entry before a marked one', [keyed(901), againstOnB(902)], [unmarked(1, '902'), marked(2, '901')], []],
    ['an unmarked against entry after a withdrawn marked one', [keyed(901), againstOnB(902)], [marked(1, '901', { withdrawn: true }), unmarked(2, '902')], [2]],
    ['an unmarked entry on two agreeing lines after a marked one', [against(901), onPrinciple(902), keyed(903, OWNER, 'b-key -> x-pick')], [marked(1, '903'), entryOn(['901', '902'], { id: 2 })], []],
    ['an unmarked entry on an old owner line after a marked one', [keyed(901), oldOwner(902)], [marked(1, '901'), unmarked(2, '902')], []],
  ];
  for (const [name, lines, entries, expected] of cases) {
    it(`Given ${name}, when the entries are judged, then ${expected.length} are reported`, () => {
      const rulings = parse(...lines);
      const sut = unqualifiedEntries;

      const result = sut(rulings, entries);

      assert.deepEqual(result.map(({ id }) => id), expected);
    });
  }
});

describe('unqualifiedEntries, the committed files', () => {
  const committed = (name) => readFileSync(new URL(`../../docs/contributing/${name}`, import.meta.url), 'utf8');

  it('Given the committed doctrine and register, when the entries are judged, then none is reported', () => {
    const { rulings } = parseRegister(committed('RULINGS.md'));
    const { entries } = parseDoctrine(committed('DOCTRINE.md'));
    const sut = unqualifiedEntries;

    const result = sut(rulings, entries);

    assert.ok(entries.length > 0);
    assert.deepEqual(result, []);
  });
});

const Y_PICK = 'a-key -> y-pick';
const due = (pick, ...ids) => [{ key: 'a-key', pick, ids }];
const onYPick = (id, tail = OWNER) => keyed(id, tail, Y_PICK);

describe('duePromotions, lines on one key', () => {
  const backedByTwo = [keyed(901), onPrinciple(902)];
  const cases = [
    ['one line ruled against the recommendation', [against(901)], []],
    ['an against ruling and an agreeing line on a principle', [against(901), onPrinciple(902)], due('x-pick', 901, 902)],
    ['an against ruling and an agreeing with ruling', [against(901), keyed(902)], due('x-pick', 901, 902)],
    ['one line ruled with the recommendation', [keyed(901)], []],
    ['a ruled line and five lines on a precedent only', [keyed(901), ...[902, 903, 904, 905, 906].map((id) => onPrecedent(id))], []],
    ['a ruled line and a line on a precedent and a principle', [keyed(901), keyed(902, 'Adopted: PRECEDENT(R-901), PRINCIPLE(YAGNI).')], due('x-pick', 901, 902)],
    ['five lines adopted on a principle', [901, 902, 903, 904, 905].map((id) => onPrinciple(id)), []],
    ['five lines adopted on an owner phrase', [901, 902, 903, 904, 905].map((id) => onOwnerPhrase(id)), []],
    ['a ruled line and a line on an owner phrase', [keyed(901), onOwnerPhrase(902)], due('x-pick', 901, 902)],
    ['two independent lines and a live line with another pick', [...backedByTwo, onYPick(903)], []],
    ['two independent lines and a vetoed line with the same pick', [...backedByTwo, onPrinciple(903, ' Rejected: no.')], []],
    ['two independent lines and a vetoed line with another pick', [...backedByTwo, onYPick(903, `${OWNER} Rejected: no.`)], due('x-pick', 901, 902)],
    ['a live line with another pick, then an against ruling', [onYPick(901), against(902)], []],
    ['an against ruling, then a with ruling on another pick', [against(901), onYPick(902)], []],
    ['a rejected against ruling', [keyed(901, 'Ruled: against the recommendation. Rejected: no.')], []],
    ['a ruled line superseding an old owner line with no key', [oldOwner(901, supersededBy(902)), unrecommended(902)], []],
    ['two lines on a principle, one superseding an old owner line with no key', [oldOwner(901, supersededBy(902)), onPrinciple(902), onPrinciple(903)], []],
    ['a keyed line with neither a ruling nor an adoption and a line on a principle', [undecided(901), onPrinciple(902)], []],
    ['an against ruling superseded by a same-pick line on a principle', [formerAgainst(), onPrinciple(902)], []],
    ['an owner ruling retired by an adopted line of another key, beside two agreeing lines with another pick', [unrecommended(901), onPrinciple(902), onYPick(903, `Ruled: no recommendation.${supersededBy(904)}`), keyed(904, 'Adopted: PRINCIPLE(YAGNI).', 'b-key -> z-pick')], []],
    ['an older against ruling, after the latest owner ruling was retired by an adopted line of another key', [keyed(901, `Ruled: against the recommendation.${supersededBy(904)}`), onYPick(902, `${OWNER}${supersededBy(903)}`), keyed(903, 'Adopted: PRINCIPLE(YAGNI).', 'b-key -> z-pick'), onPrinciple(904)], []],
    ['an older against ruling, after the latest owner ruling was retired by a line adopted with no trade-off', [keyed(901, `Ruled: against the recommendation.${supersededBy(904)}`), onYPick(902, `${OWNER}${supersededBy(903)}`), '- R-903 [] Line. Adopted: no trade-off: mechanics only.', onPrinciple(904)], []],
    ['an against ruling, a later with ruling for its pick, and a live line with another pick', [against(901), keyed(902), onYPick(903, 'Adopted: PRINCIPLE(YAGNI).')], []],
    ['an against ruling whose adopted heir was vetoed, beside a fresh adopted line of its pick', [keyed(901, `Ruled: against the recommendation.${supersededBy(902)}`), onPrinciple(902, ' Rejected: no.'), onPrinciple(903)], []],
    ['an against ruling the owner replaced by a ruling on another key, beside a fresh adopted line of its pick', [keyed(901, `Ruled: against the recommendation.${supersededBy(902)}`), keyed(902, OWNER, 'b-key -> z-pick'), onPrinciple(903)], []],
    ['a live against ruling, older than an against ruling the owner replaced by a ruling on another key', [against(901), keyed(902, `Ruled: against the recommendation.${supersededBy(903)}`), keyed(903, OWNER, 'b-key -> z-pick')], []],
    ['an against ruling retired by an adopted line of another key, its pick held by no live line', [keyed(901, `Ruled: against the recommendation.${supersededBy(902)}`), keyed(902, 'Adopted: PRINCIPLE(YAGNI).', 'b-key -> z-pick')], []],
    ['an against ruling inherited by a same-pick line, beside a live line with another pick', [formerAgainst(), onPrinciple(902), onYPick(903, 'Adopted: PRINCIPLE(YAGNI).')], []],
    ['an owner line superseded by a same-pick line on a principle, beside a second line on a principle', [keyed(901, `${OWNER}${supersededBy(902)}`), onPrinciple(902), onPrinciple(903)], due('x-pick', 902, 903)],
    ['an owner line reached through its heir and a second owner line', [keyed(901, `${OWNER}${supersededBy(902)}`), onPrecedent(902), keyed(903)], due('x-pick', 902, 903)],
  ];
  for (const [name, lines, expected] of cases) {
    it(`Given ${name}, when promotions are read with no entry, then ${expected.length} are due`, () => {
      const rulings = parse(...lines);
      const sut = duePromotions;

      const result = sut(rulings, []);

      assert.deepEqual(result, expected);
    });
  }

  const heard = [
    ['cites the line as evidence', entryOn(['902']), []],
    ['is withdrawn and cites the line as evidence', entryOn(['902'], { withdrawn: true }), []],
    ['lists the line only as a counter-case', entryOn(['903'], { counterCases: ['902'] }), due('x-pick', 902, 904)],
    ['cites another pick of the key', entryOn(['901']), due('x-pick', 902, 904)],
    ['cites the same pick of another key', entryOn(['903']), due('x-pick', 902, 904)],
  ];
  for (const [name, entry, expected] of heard) {
    it(`Given an entry that ${name}, when promotions are read, then ${expected.length} are due`, () => {
      const rulings = parse(onYPick(901, `${OWNER}${supersededBy(902)}`), against(902), keyed(903, OWNER, 'b-key -> x-pick'), onPrinciple(904));
      const sut = duePromotions;

      const result = sut(rulings, [entry]);

      assert.deepEqual(result, expected);
    });
  }

  const silenced = [
    ['superseded by lines with the same pick', [keyed(901, `${OWNER}${supersededBy(903)}`), onPrinciple(902, supersededBy(904)), keyed(903), onPrinciple(904)], ['901', '902'], []],
    ['of the same pick, one superseded and one live', [keyed(901, `${OWNER}${supersededBy(903)}`), onPrinciple(902), keyed(903)], ['901', '902'], []],
    ['older than a ruling on another pick, one superseded and one live', [keyed(901, `${OWNER}${supersededBy(904)}`), onPrinciple(902), onYPick(903, `${OWNER}${supersededBy(904)}`), keyed(904)], ['901', '902'], due('x-pick', 902, 904)],
    ['older than a rejected ruling on another pick', [keyed(901), onYPick(902, `${OWNER} Rejected: no.`), onPrinciple(903)], ['901'], []],
    ['of another pick, adopted then rejected', [keyed(901), onPrinciple(902), onYPick(903, 'Adopted: PRINCIPLE(YAGNI). Rejected: no.')], ['903'], due('x-pick', 901, 902)],
    ['older than a line adopted on another pick', [keyed(901), onYPick(902, `Adopted: PRINCIPLE(YAGNI).${supersededBy(903)}`), onPrinciple(903)], ['901'], []],
    ['that hold the pick now, all older than an overruling line', [keyed(901), onPrinciple(902), onYPick(903, `${OWNER}${supersededBy(905)}`), keyed(904, `${OWNER}${supersededBy(905)}`), keyed(905, OWNER, 'b-key -> z-pick')], ['901', '902'], []],
    ['of another pick, rejected', [onYPick(901, `${OWNER} Rejected: no.`), keyed(902), onPrinciple(903)], ['901'], due('x-pick', 902, 903)],
  ];
  for (const [name, lines, evidence, expected] of silenced) {
    it(`Given a withdrawn entry on lines ${name}, when promotions are read, then ${expected.length} are due`, () => {
      const rulings = parse(...lines);
      const sut = duePromotions;

      const result = sut(rulings, [entryOn(evidence, { withdrawn: true })]);

      assert.deepEqual(result, expected);
    });
  }

  it('Given an entry withdrawn by a reversal, when the owner returns to its pick with two agreeing lines, then the pick is due again', () => {
    const rulings = parse(keyed(901, `${OWNER}${supersededBy(903)}`), onYPick(902, `${OWNER}${supersededBy(903)}`), keyed(903), onPrinciple(904));
    const sut = duePromotions;

    const result = sut(rulings, [entryOn(['901'], { withdrawn: true })]);

    assert.deepEqual(result, due('x-pick', 903, 904));
  });

  it('Given an against ruling and an agreeing line on each of two keys, when promotions are read, then both keys are due in register order', () => {
    const rulings = parse(
      keyed(901, 'Ruled: against the recommendation.', 'b-key -> x-pick'),
      against(902),
      oldOwner(903),
      keyed(904, 'Adopted: PRINCIPLE(YAGNI).', 'b-key -> x-pick'),
      onPrinciple(905),
    );
    const sut = duePromotions;

    const result = sut(rulings, []);

    assert.deepEqual(result, [{ key: 'b-key', pick: 'x-pick', ids: [901, 904] }, ...due('x-pick', 902, 905)]);
  });
});

describe('duePromotions, a register whose ids are written twice', () => {
  const PAIRS = 30;
  const READ_BUDGET = 100000;
  const twice = (id, status) => [onPrinciple(id, status), onPrinciple(id, status)];

  it('Given each id written twice along one supersession chain, when promotions are read, then a line is not walked once per path that reaches it', () => {
    const chain = Array.from({ length: PAIRS }, (_, step) => twice(901 + step, supersededBy(902 + step))).flat();
    let reads = 0;
    const counted = (ruling) => new Proxy(ruling, {
      get(target, property) {
        reads += 1;
        if (reads > READ_BUDGET) throw new Error(`more than ${READ_BUDGET} reads of ${2 * PAIRS + 2} lines`);
        return target[property];
      },
    });
    const rulings = parse(...chain, ...twice(901 + PAIRS, '')).map(counted);
    const sut = duePromotions;

    const result = sut(rulings, []);

    assert.deepEqual(result, []);
  });
});

const M_X = 'm-key -> x-pick';
const M_Y = 'm-key -> y-pick';
const VETOED = ' Rejected: no.';
const adoptedOn = (id, entryId, status = '', tradeOff = M_X) =>
  keyed(id, `Adopted: DOCTRINE(D-${entryId}).${status}`, tradeOff);
const reversal = (former, tail = OWNER, tradeOff = M_Y) => [former, keyed(903, tail, tradeOff)];
const counter = (ruling, cause, entry = 1) => ({ entry, ruling, cause });

describe('missingCounterCases, a line against an entry whose evidence is one keyed line', () => {
  const formerOnEntry = adoptedOn(902, 1, supersededBy(903));
  const cases = [
    ['a live line with another pick', [onYPick(902)], [counter(902, 'opposes')]],
    ['a live line with the same pick', [keyed(902)], []],
    ['a superseded line with another pick', [onYPick(902, `${OWNER}${supersededBy(903)}`), keyed(903)], []],
    ['a vetoed line with another pick', [onYPick(902, `${OWNER}${VETOED}`)], []],
    ['a vetoed line with the same pick', [keyed(902, `${OWNER}${VETOED}`)], [counter(902, 'vetoed')]],
    ['a vetoed line of another key adopted on the entry', [adoptedOn(902, 1, VETOED)], [counter(902, 'vetoed')]],
    ['a vetoed line of another key adopted on another entry', [adoptedOn(902, 2, VETOED)], []],
    ['a vetoed line of another key adopted on a ruling numbered like the entry', [keyed(902, `Adopted: R-001.${VETOED}`, 'n-key -> y-pick')], []],
    ['a live line of another key adopted on the entry', [adoptedOn(902, 1)], []],
    ['a reversal of a line adopted on the entry', reversal(formerOnEntry), [counter(903, 'opposes')]],
    ['a same-pick heir of a line adopted on the entry', reversal(formerOnEntry, OWNER, M_X), []],
    ['a reversal of a line adopted on another entry', reversal(adoptedOn(902, 2, supersededBy(903))), []],
    ['a line of another key superseding a line adopted on the entry', reversal(formerOnEntry, OWNER, 'n-key -> y-pick'), []],
    ['a vetoed reversal of a line adopted on the entry', reversal(formerOnEntry, `${OWNER}${VETOED}`), []],
    ['a reversal that does not supersede the line adopted on the entry', reversal(adoptedOn(902, 1, supersededBy(904))), []],
    ['a live line with no key', [keyless(902)], []],
    ['a vetoed line with no key adopted on the entry', [oldAdopted(902).replace('x.', `DOCTRINE(D-1).${VETOED}`)], []],
  ];
  for (const [name, others, expected] of cases) {
    it(`Given ${name}, when counter-cases are read, then ${expected.length} are missing`, () => {
      const rulings = parse(keyed(901), ...others);
      const sut = missingCounterCases;

      const result = sut(rulings, [entryOn(['901'])]);

      assert.deepEqual(result, expected);
    });
  }

  const otherKey = keyed(902, OWNER, 'n-key -> x-pick');
  const againstOneOfTwo = [
    ['a vetoed line with the pick of one of them', keyed(903, `${OWNER}${VETOED}`), 'vetoed'],
    ['a live line opposing one of them', onYPick(903), 'opposes'],
  ];
  for (const [name, line, cause] of againstOneOfTwo) {
    it(`Given evidence on two keys and ${name}, when counter-cases are read, then it is missing`, () => {
      const rulings = parse(keyed(901), otherKey, line);
      const sut = missingCounterCases;

      const result = sut(rulings, [entryOn(['901', '902'])]);

      assert.deepEqual(result, [counter(903, cause)]);
    });
  }

  const silent = [
    ['already lists it as a counter-case', { counterCases: ['902'] }],
    ['is withdrawn', { withdrawn: true }],
  ];
  for (const [name, overrides] of silent) {
    it(`Given an entry that ${name}, when counter-cases are read, then none is missing`, () => {
      const rulings = parse(keyed(901), onYPick(902));
      const sut = missingCounterCases;

      const result = sut(rulings, [entryOn(['901'], overrides)]);

      assert.deepEqual(result, []);
    });
  }

  it('Given two entries and two opposing lines, when counter-cases are read, then they come by entry, then by ruling', () => {
    const rulings = parse(keyed(901), onYPick(902), onYPick(903));
    const sut = missingCounterCases;

    const result = sut(rulings, [entryOn(['901'], { id: 2 }), entryOn(['901'])]);

    assert.deepEqual(result, [
      counter(902, 'opposes', 2), counter(903, 'opposes', 2), counter(902, 'opposes'), counter(903, 'opposes'),
    ]);
  });
});

const reverses = (id) => `an adopted line cannot overturn R-${id}: a line that changes its key or pick is "Ruled:"`;

describe('precedentFindings, a line that supersedes a ruling without keeping its key and pick', () => {
  const reported = [
    ['an adopted line supersedes an owner ruling with another pick', [opposing(901, supersededBy(905)), onPrinciple(905)], [901]],
    ['an adopted line supersedes an adopted line with another pick', [onYPick(901, `Adopted: PRINCIPLE(YAGNI).${supersededBy(905)}`), onPrinciple(905)], [901]],
    ['an adopted line supersedes the owner ruling that followed an older ruling for its pick', [keyed(901, `Ruled: against the recommendation.${supersededBy(905)}`), opposing(902, supersededBy(905)), onPrinciple(905)], [902]],
    ['a line adopted on a precedent supersedes the opposing line, which then no longer contests it', [keyed(901), opposing(902, supersededBy(905)), citing(901)], [902]],
    ['an adopted line supersedes an owner ruling of another key', [keyed(901, `${OWNER}${supersededBy(905)}`, 'b-key -> y-pick'), onPrinciple(905)], [901]],
    ['a line adopted with no trade-off supersedes an owner ruling', [keyed(901, `${OWNER}${supersededBy(905)}`), '- R-905 [] Line. Adopted: no trade-off: mechanics only.'], [901]],
    ['an adopted line supersedes an adopted line of another key', [keyed(901, `Adopted: PRINCIPLE(YAGNI).${supersededBy(905)}`, 'b-key -> y-pick'), onPrinciple(905)], [901]],
    ['a line adopted with no trade-off supersedes an adopted line', [onPrinciple(901, supersededBy(905)), '- R-905 [] Line. Adopted: no trade-off: mechanics only.'], [901]],
    ['an adopted line supersedes two lines written with one id, one of them for its pick', [opposing(901, supersededBy(905)), keyed(901, `${OWNER}${supersededBy(905)}`), onPrinciple(905)], [901]],
    ['an adopted line supersedes two owner rulings with another pick', [opposing(901, supersededBy(905)), opposing(902, supersededBy(905)), onPrinciple(905)], [901, 902]],
  ];
  for (const [name, lines, reversed] of reported) {
    it(`Given ${name}, when checked, then the adopted line is refused once per ruling it reverses`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, reversed.map((id) => ({ line: 2 + lines.length, message: reverses(id) })));
    });
  }

  const clean = [
    ['an owner ruling supersedes a line with another pick', [opposing(901, supersededBy(905)), keyed(905)]],
    ['an adopted line refines the owner ruling that reversed the line', [opposing(901, supersededBy(905)), keyed(902, `${OWNER}${supersededBy(905)}`), onPrinciple(905)]],
    ['an adopted line supersedes a line with the same pick', [keyed(901, `${OWNER}${supersededBy(905)}`), onPrinciple(905)]],
    ['a later line names an earlier ruled line with another pick as its superseder', [opposing(901), keyed(905, `${OWNER}${supersededBy(901)}`)]],
    ['an adopted line supersedes an old line with no key', [oldOwner(901, supersededBy(905)), onPrinciple(905)]],
    ['a line with another pick is superseded by an id with no line', [opposing(901, supersededBy(999)), onPrinciple(905)]],
  ];
  for (const [name, lines] of clean) {
    it(`Given ${name}, when checked, then nothing is found`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, []);
    });
  }
});

describe('precedentFindings, a superseder that names no decider', () => {
  it('Given a keyed line with neither a ruling nor an adoption that supersedes another pick, when checked, then only its missing decider is reported', () => {
    const rulings = parse(opposing(901, supersededBy(905)), undecided(905));
    const sut = precedentFindings;

    const result = sut(rulings);

    assert.deepEqual(result, [{ line: 4, message: NEEDS_DECIDER }]);
  });
});

const SEED = 20261222;
const RANDOM_REGISTERS = 3000;
const MIN_LINES = 3;
const EXTRA_LINES = 4;
const KEYLESS_SHARE = 0.15;
const SUPERSEDED_SHARE = 0.35;
const VETOED_SHARE = 0.1;
const RANDOM_DECIDERS = [OWNER, 'Ruled: against the recommendation.', 'Ruled: no recommendation.', 'Adopted: PRINCIPLE(YAGNI).', 'Adopted: OWNER(types over runtime checks).'];
const RANDOM_TRADE_OFFS = ['a-key -> x-pick', 'a-key -> x-pick', 'a-key -> y-pick', 'a-key -> y-pick', 'b-key -> z-pick'];

function randomStatus(id, last, random) {
  const roll = random();
  if (roll < SUPERSEDED_SHARE && id < last) return supersededBy(id + 1 + Math.floor(random() * (last - id)));
  return roll > 1 - VETOED_SHARE ? ' Rejected: no.' : '';
}

function randomLine(id, last, random) {
  const status = randomStatus(id, last, random);
  if (random() < KEYLESS_SHARE) return `- R-${id} [] Line. Adopted: no trade-off: mechanics only.${status}`;
  return keyed(id, `${oneOf(RANDOM_DECIDERS, random)}${status}`, oneOf(RANDOM_TRADE_OFFS, random));
}

function randomRegisters() {
  const random = seeded(SEED);
  return Array.from({ length: RANDOM_REGISTERS }, () => {
    const size = MIN_LINES + Math.floor(random() * EXTRA_LINES);
    return parse(...Array.from({ length: size }, (_, index) => randomLine(901 + index, 900 + size, random)));
  });
}

const latestOwnerPick = (rulings, key) => rulings
  .filter((line) => line.tradeOff?.key === key && line.ruled !== null && line.status?.kind !== 'rejected')
  .sort((a, b) => b.id - a.id)[0]?.tradeOff.pick;

describe('duePromotions, on random registers', () => {
  it('Given random registers, when promotions are read, then each one names the pick of the latest ruling the owner made on its key', () => {
    const registers = randomRegisters();
    const sut = duePromotions;

    const result = registers.flatMap((rulings) => sut(rulings, []).filter(({ key, pick }) => latestOwnerPick(rulings, key) !== pick));

    assert.deepEqual(result, []);
  });

  it('Given random registers, when promotions are read, then the lines of each one qualify an unmarked entry written after a marked one', () => {
    const registers = randomRegisters();
    const sut = duePromotions;
    const firstMarked = entryOn([], { tested: ['901'] });

    const result = registers.flatMap((rulings) => sut(rulings, [])
      .filter(({ ids }) => unqualifiedEntries(rulings, [firstMarked, entryOn(ids.map(String), { id: 2 })]).length > 0));

    assert.deepEqual(result, []);
  });
});

// Replays the register in order: a cited line silences its pick until the owner rules for another one.
function silencedPicks(rulings, key, cited) {
  const silent = new Set();
  for (const line of rulings.filter((candidate) => candidate.tradeOff?.key === key)) {
    const { pick } = line.tradeOff;
    const kept = silent.has(pick);
    if (line.ruled !== null && line.status?.kind !== 'rejected') silent.clear();
    if (kept || cited.has(line.id)) silent.add(pick);
  }
  return silent;
}

describe('duePromotions, a withdrawn entry on random registers', () => {
  it('Given random registers and random evidence, when promotions are read, then a cited pick stays silent until the owner rules for another one', () => {
    const random = seeded(SEED);
    const draws = randomRegisters().map((rulings) => ({ rulings, cited: new Set([oneOf(rulings, random).id, oneOf(rulings, random).id]) }));
    const sut = duePromotions;

    const result = draws.map(({ rulings, cited }) => sut(rulings, [entryOn([...cited].map(String), { withdrawn: true })]));

    const uncited = draws.map(({ rulings }) => sut(rulings, []));
    const expected = draws.map(({ rulings, cited }, index) =>
      uncited[index].filter(({ key, pick, ids }) => !silencedPicks(rulings, key, cited).has(pick) && !ids.every((id) => cited.has(id))));
    assert.deepEqual(result, expected);
    assert.notDeepEqual(result, uncited);
  });
});

const RANDOM_SAMPLES = 500;
const PHRASE_LETTERS = [...'abcdeXYZé'];
const PHRASE_CHARS = [...PHRASE_LETTERS, ...'0123456789'];
const MAX_RUN = 4;
const MAX_TAILS = 2;
const MAX_WORDS = 20;
const MAX_BASES = 4;
const MAX_ID = 99999;
const FIRST_RULING_ID = 100;

const upTo = (max, random) => Math.floor(random() * (max + 1));
const drawn = (items, length, random) => Array.from({ length }, () => oneOf(items, random)).join('');

function randomWord(random) {
  const head = drawn(PHRASE_CHARS, 1 + upTo(MAX_RUN - 1, random), random);
  const tail = () => oneOf(["'", '-'], random) + oneOf(PHRASE_LETTERS, random) + drawn(PHRASE_CHARS, upTo(MAX_RUN - 1, random), random);
  return head + Array.from({ length: upTo(MAX_TAILS, random) }, tail).join('');
}

function randomPhrase(random) {
  const words = Array.from({ length: 1 + upTo(MAX_WORDS - 1, random) }, () => randomWord(random));
  return words.reduce((phrase, word) => {
    const longer = `${phrase} ${word}`;
    return longer.length > MAX_PUBLIC_PHRASE_LENGTH ? phrase : longer;
  });
}

describe('parseBasis, on random owner phrases', () => {
  it('Given random phrases of the public form, when each is cited by a register line, then the basis, the line and the findings hold', () => {
    const random = seeded(SEED);
    const phrases = Array.from({ length: RANDOM_SAMPLES }, () => randomPhrase(random));
    const sut = parseBasis;

    const result = phrases.map((phrase) => {
      const rulings = parse(keyed(901, `Adopted: OWNER(${phrase}).`));
      return { basis: sut(`OWNER(${phrase})`), written: rulings.map(formatRulingLine), findings: precedentFindings(rulings) };
    });

    assert.equal(result.length, RANDOM_SAMPLES);
    assert.deepEqual(result, phrases.map((phrase) => ({
      basis: [{ kind: 'owner', ref: phrase }],
      written: [keyed(901, `Adopted: OWNER(${phrase}).`)],
      findings: [],
    })));
  });
});

const randomId = (random) => FIRST_RULING_ID + upTo(MAX_ID - FIRST_RULING_ID, random);
const basis = (text, kind, ref) => ({ text, expected: { kind, ref } });
const numbered = (write, kind) => (random) => {
  const id = randomId(random);
  return basis(write(id), kind, id);
};
const quoted = (write, kind, draw) => (random) => {
  const text = draw(random);
  return basis(write(text), kind, text);
};
const randomPath = (random) => `engine/src/${randomWord(random)}.js`;

const OLDER_BASES = [
  numbered((id) => `R-${id}`, 'ruling'),
  numbered((id) => `PRECEDENT(R-${id})`, 'precedent'),
  numbered((id) => `DOCTRINE(D-${id})`, 'doctrine'),
  quoted((text) => `PRINCIPLE(${text})`, 'principle', randomPhrase),
  quoted((text) => `PATTERN(${text})`, 'pattern', randomPath),
  quoted((text) => `BRIEF(${text})`, 'brief', randomPhrase),
  quoted((text) => `REFERENCE(${text})`, 'reference', randomPhrase),
];

const randomBasisList = (random) =>
  Array.from({ length: 1 + upTo(MAX_BASES - 1, random) }, () => oneOf(OLDER_BASES, random)(random));

describe('parseBasis, on random lists of the older bases', () => {
  it('Given random lists of one to four bases, when each joined text is parsed, then it gives the bases in order', () => {
    const random = seeded(SEED);
    const lists = Array.from({ length: RANDOM_SAMPLES }, () => randomBasisList(random));
    const sut = parseBasis;

    const result = lists.map((list) => sut(list.map(({ text }) => text).join(', ')));

    assert.equal(result.length, RANDOM_SAMPLES);
    assert.deepEqual(result, lists.map((list) => list.map(({ expected }) => expected)));
  });
});

const REWRITTEN_SHARE = 0.6;
const WITHDRAWN_SHARE = 0.5;
const MARKED_SHARE = 0.3;
const CITED_ENTRY_IDS = ['D-1', 'D-2', 'D-3'];
const WRITTEN_ENTRY_IDS = ['D-1', 'D-2'];
const MAX_EVIDENCE = 3;
const MAX_COUNTER_CASES = 2;
const EXIT_WITH_FINDINGS = 2;

const rewriteBasis = (line, random) => (random() < REWRITTEN_SHARE
  ? line.replace('PRINCIPLE(YAGNI)', `DOCTRINE(${oneOf(CITED_ENTRY_IDS, random)})`)
  : line);

const drawnIds = (rulings, length, random) =>
  [...new Set(Array.from({ length }, () => `R-${oneOf(rulings, random).id}`))];

const maybeMarked = (ref, random) => (random() < MARKED_SHARE ? `${ref} (tested)` : ref);

function randomEntry(id, rulings, random) {
  const evidence = drawnIds(rulings, 1 + upTo(MAX_EVIDENCE - 1, random), random).map((ref) => maybeMarked(ref, random));
  const counters = drawnIds(rulings, upTo(MAX_COUNTER_CASES, random), random).map((ref) => `${ref} — why`);
  return {
    id,
    evidence: evidence.join(', '),
    counters: counters.join('; ') || 'none',
    withdrawn: random() < WITHDRAWN_SHARE,
  };
}

const entryText = ({ id, evidence, counters }, rule) => [
  `## ${id} — Fixture`,
  '- **Trigger:** a trigger',
  `- **Rule:** ${rule}`,
  `- **Evidence:** ${evidence}`,
  `- **Counter-cases:** ${counters}`,
].join('\n');

const doctrineText = (entries, ruleOf) => entries.map((entry) => entryText(entry, ruleOf(entry))).join('\n\n');

const standingRule = () => 'a rule';
const maybeWithdrawnRule = ({ withdrawn }) => (withdrawn ? 'withdrawn — a reason' : 'a rule');

function findingLines(doctrine, register) {
  const io = makeCaptureIo();
  const deps = {
    cwd: () => '/work',
    isFile: () => true,
    readFile: (path) => (path.endsWith('doctrine.md') ? doctrine : register),
  };
  const code = doctrineLint(['doctrine.md', 'register.md'], io, deps);
  return code === EXIT_WITH_FINDINGS ? io.stdout.writes : [];
}

function lintOf(rulings, doctrine) {
  const register = `# Rulings\n\n${rulings.map(({ raw }) => raw).join('\n')}\n`;
  const { entries } = parseDoctrine(doctrine);
  return {
    findings: findingLines(doctrine, register),
    due: duePromotions(rulings, entries),
    counters: missingCounterCases(rulings, entries).map((note) => JSON.stringify(note)),
  };
}

function withdrawalRuns() {
  const random = seeded(SEED);
  return randomRegisters().map((drawn) => {
    const rulings = parse(...drawn.map(({ raw }) => rewriteBasis(raw, random)));
    const entries = WRITTEN_ENTRY_IDS.map((id) => randomEntry(id, rulings, random));
    return {
      before: lintOf(rulings, doctrineText(entries, standingRule)),
      after: lintOf(rulings, doctrineText(entries, maybeWithdrawnRule)),
    };
  });
}

const added = (before, after) => after.filter((item) => !before.includes(item));
const countOf = (runs, holds) => runs.filter(holds).length;

describe('withdrawal, on random registers and doctrines', () => {
  it('Given random entries, when a random set of them is withdrawn, then no finding or counter-case is added and no promotion changes', () => {
    const sut = withdrawalRuns;

    const result = sut();

    assert.deepEqual(result.flatMap(({ before, after }) => added(before.findings, after.findings)), []);
    assert.deepEqual(result.flatMap(({ before, after }) => added(before.counters, after.counters)), []);
    assert.deepEqual(result.map(({ after }) => after.due), result.map(({ before }) => before.due));
    const reached = {
      due: countOf(result, ({ before }) => before.due.length > 0),
      fewerFindings: countOf(result, ({ before, after }) => after.findings.length < before.findings.length),
      fewerCounters: countOf(result, ({ before, after }) => after.counters.length < before.counters.length),
    };
    assert.ok(reached.due > 0);
    assert.ok(reached.fewerFindings > 0);
    assert.ok(reached.fewerCounters > 0);
  });
});
