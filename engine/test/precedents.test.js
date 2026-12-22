import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDoctrine } from '../src/doctrine.js';
import { parseBasis, precedentFindings, precedentIndex, unqualifiedEntries } from '../src/precedents.js';
import { parseRegister } from '../src/rulings.js';

const parse = (...lines) => parseRegister('# Rulings\n\n' + lines.join('\n') + '\n').rulings;

describe('parseBasis', () => {
  const single = [
    ['a bare ruling', 'R-936', 'ruling', 936],
    ['a precedent', 'PRECEDENT(R-901)', 'precedent', 901],
    ['a doctrine entry', 'DOCTRINE(D-91)', 'doctrine', 91],
    ['a principle', 'PRINCIPLE(YAGNI and KISS)', 'principle', 'YAGNI and KISS'],
    ['a pattern', 'PATTERN(engine/src/rulings.js)', 'pattern', 'engine/src/rulings.js'],
    ['a brief', 'BRIEF(measurable from now on)', 'brief', 'measurable from now on'],
    ['a free text padded with spaces', 'BRIEF( x )', 'brief', ' x '],
    ['a reason holding a comma', 'no trade-off: same output, fewer lines', 'none', 'same output, fewer lines'],
  ];
  for (const [name, text, kind, ref] of single) {
    it(`Given ${name}, when the basis is parsed, then it is one ${kind} basis`, () => {
      const sut = parseBasis;

      const result = sut(text);

      assert.deepEqual(result, [{ kind, ref }]);
    });
  }

  it('Given two tokens, when the basis is parsed, then both are returned in order', () => {
    const sut = parseBasis;

    const result = sut('R-936, DOCTRINE(D-91)');

    assert.deepEqual(result, [{ kind: 'ruling', ref: 936 }, { kind: 'doctrine', ref: 91 }]);
  });

  const refused = [
    'PRINCIPLE(YAGNI, KISS)', 'PRINCIPLE(a (b))', 'PRINCIPLE()', 'PRINCIPLE( )', 'OTHER(x)', 'R-12',
    'xR-936', 'R-936x', 'xPRECEDENT(R-901)', 'PRECEDENT(R-901)x', 'PRECEDENT(R-12)', 'xDOCTRINE(D-91)',
    'DOCTRINE(D-91)x', 'DOCTRINE(D-)', 'xPRINCIPLE(a)', 'PRINCIPLE(a)x', 'xPATTERN(a)', 'PATTERN(a)x',
    'xBRIEF(a)', 'BRIEF(a)x', 'R-936,DOCTRINE(D-91)', 'R-936, ', 'no trade-off', 'no trade-off: ',
    'no trade-off:  ', 'so no trade-off: x', 'R-936, no trade-off: x',
  ];
  for (const text of refused) {
    it(`Given the text "${text}", when the basis is parsed, then it is refused`, () => {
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
  ];
  for (const [name, lines, message] of reported) {
    it(`Given ${name}, when checked, then it reports: ${message}`, () => {
      const rulings = parse(...lines);
      const sut = precedentFindings;

      const result = sut(rulings);

      assert.deepEqual(result, [{ line: 3 + lines.findIndex((line) => line.startsWith('- R-905 ')), message }]);
    });
  }

  const clean = [
    ['the target was ruled by the owner', [keyed(901), citing(901)]],
    ['the target rests on a precedent and a principle', [keyed(901), keyed(902, 'Adopted: PRECEDENT(R-901), PRINCIPLE(a).'), citing(902)]],
    ['the target is superseded only after the line', [keyed(901, `${OWNER} Superseded by R-906: all.`), citing(901)]],
    ['the target was vetoed', [keyed(901, `${OWNER} Rejected: no.`), citing(901)]],
    ['the opposing line was vetoed', [keyed(901), opposing(902, ' Rejected: no.'), citing(901)]],
    ['the opposing line was superseded by the line', [keyed(901), opposing(902, ' Superseded by R-905: all.'), citing(901)]],
    ['the opposing line was superseded before the line', [keyed(901), opposing(902, ' Superseded by R-903: all.'), citing(901)]],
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

  it('Given keys used at different times, when the index is built, then the highest listed id comes first', () => {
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
  ({ id: 1, evidence, counterCases: [], withdrawn: false, ...overrides });
const against = (id) => keyed(id, 'Ruled: against the recommendation.');
const unrecommended = (id) => keyed(id, 'Ruled: no recommendation.');
const onPrinciple = (id, status = '') => keyed(id, `Adopted: PRINCIPLE(YAGNI).${status}`);
const idsIn = (lines) => parse(...lines).map(({ id }) => String(id));

describe('unqualifiedEntries, lines on one key and pick', () => {
  const unbacked = [
    ['one line ruled with the recommendation', [keyed(901)]],
    ['one line ruled with no recommendation', [unrecommended(901)]],
    ['an owner line and a line adopted on a precedent only', [keyed(901), onPrecedent(902)]],
    ['five lines adopted on a principle', [901, 902, 903, 904, 905].map((id) => onPrinciple(id))],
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
    ['an old adopted line superseding an old owner line', [oldOwner(901, supersededBy(902)), oldAdopted(902)], ['902'], false],
    ['an old adopted line two supersessions after an old owner line', [oldOwner(901, supersededBy(902)), oldAdopted(902, supersededBy(903)), oldAdopted(903)], ['903'], false],
    ['an old adopted line beside an owner line superseded by another ruling', [oldOwner(901, supersededBy(903)), oldAdopted(902)], ['902'], true],
    ['an old adopted line superseding a keyed owner line', [formerAgainst(), oldAdopted(902)], ['902'], true],
    ['a keyed adopted line superseding an old owner line with no key', [oldOwner(901, supersededBy(902)), onPrinciple(902)], ['902'], false],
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
