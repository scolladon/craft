import { test } from 'node:test';
import assert from 'node:assert/strict';
import { main } from '../src/rulings-hint-main.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';

const REGISTER_FILE = 'docs/RULINGS.md';
const MATCHING = '- R-900 [src/a.js] Keep a settled.';
const PATHLESS = '- R-901 [] Keep b settled.';
const PARSE_MESSAGE = 'not a ruling line: expected "- R-NNN [paths] statement."';
const HEADER = 'Rulings (settled for these paths — a proposal that re-opens one escalates):';

const registerOf = (...lines) => `# Rulings\n\n${lines.join('\n')}\n`;

function run({ argv = ['--register', REGISTER_FILE], register, stdin = '' }) {
  const io = makeCaptureIo();
  const deps = {
    readFile: () => {
      if (register === undefined) throw new Error('ENOENT: no such file');
      return register;
    },
    readStdin: () => stdin,
  };
  const code = main(argv, io, deps);
  return { code, out: io.stdout.joined(), err: io.stderr.joined() };
}

test('Given one matching and one path-less ruling, When a touched path matches, Then header, line and tail are printed', () => {
  const register = registerOf(MATCHING, PATHLESS);

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.code, 0);
  assert.equal(
    result.out,
    `${HEADER}\n${MATCHING}\n(1 rulings carry no paths — search ${REGISTER_FILE} by topic)\n`,
  );
});

test('Given a register, When no ruling matches and none is path-less, Then nothing is printed', () => {
  const register = registerOf(MATCHING);

  const result = run({ register, stdin: 'src/other.js\n' });

  assert.deepEqual(result, { code: 0, out: '', err: '' });
});

test('Given only path-less rulings, When no ruling matches, Then nothing is printed', () => {
  const register = registerOf(PATHLESS);

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.out, '');
});

test('Given no path-less ruling, When a ruling matches, Then the tail line is absent', () => {
  const register = registerOf(MATCHING);

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.out, `${HEADER}\n${MATCHING}\n`);
});

test('Given superseded and rejected rulings, When their path is touched, Then their raw lines print verbatim in id order', () => {
  const superseded = '- R-902 [src/a.js] Old way. Superseded by R-903: whole.';
  const later = '- R-903 [src/a.js] New way.';
  const rejected = '- R-904 [src/a.js] Odd way. Rejected: not needed.';
  const register = registerOf(superseded, later, rejected);

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.out, `${HEADER}\n${superseded}\n${later}\n${rejected}\n`);
});

test('Given blank and duplicate stdin lines, When the slice is built, Then each path counts once and the ruling prints once', () => {
  const register = registerOf(MATCHING);

  const result = run({ register, stdin: '\nsrc/a.js\n\n  src/a.js  \n' });

  assert.equal(result.out, `${HEADER}\n${MATCHING}\n`);
});

test('Given only blank stdin lines, When a ruling matches every path, Then nothing is printed', () => {
  const register = registerOf('- R-906 [**] Keep everything settled.');

  const result = run({ register, stdin: '\n  \n' });

  assert.deepEqual(result, { code: 0, out: '', err: '' });
});

test('Given a stdin path padded with spaces, When it is the only touched path, Then the trimmed path matches', () => {
  const register = registerOf(MATCHING);

  const result = run({ register, stdin: '  src/a.js  \n' });

  assert.equal(result.out, `${HEADER}\n${MATCHING}\n`);
});

test('Given a missing register, When main runs, Then a stderr note is written and the exit is 0', () => {
  const sut = run;

  const result = sut({ register: undefined, stdin: 'src/a.js\n' });

  assert.deepEqual(result, { code: 0, out: '', err: 'craft-rulings-hint: ENOENT: no such file\n' });
});

test('Given a register with a parse error, When main runs, Then a stderr note names the line and the exit is 0', () => {
  const register = registerOf(MATCHING, '- R-905 broken');

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.code, 0);
  assert.equal(result.out, '');
  assert.equal(result.err, `craft-rulings-hint: ${REGISTER_FILE} has parse errors (line 4: ${PARSE_MESSAGE})\n`);
});

test('Given a register path with a control character, When the tail is printed, Then the path is escaped', () => {
  const register = registerOf(MATCHING, PATHLESS);

  const result = run({ register, stdin: 'src/a.js\n', argv: ['--register', 'a\u001bb'] });

  assert.equal(result.out, `${HEADER}\n${MATCHING}\n(1 rulings carry no paths — search a\\x1bb by topic)\n`);
});

test('Given a register path with a control character, When the register has a parse error, Then the note escapes it', () => {
  const register = registerOf('- R-905 broken');

  const result = run({ register, stdin: 'src/a.js\n', argv: ['--register', 'a\u001bb'] });

  assert.ok(result.err.startsWith('craft-rulings-hint: a\\x1bb has parse errors'));
  assert.ok(!result.err.includes('\u001b'));
});

for (const argv of [[], ['--register'], ['--other', 'x'], ['--register', 'a', '--bogus']]) {
  test(`Given the arguments ${JSON.stringify(argv)}, When main runs, Then usage goes to stderr and the exit is 2`, () => {
    const result = run({ argv, register: registerOf(MATCHING) });

    assert.deepEqual(result, { code: 2, out: '', err: 'usage: rulings-hint --register <file>\n' });
  });
}

const INDEX_HEADER = 'Precedents by trade-off (reuse a key when the question is the same):';
const OWNER = 'Ruled: with the recommendation.';
const keyed = (id, tradeOff, tail = OWNER) => `- R-${id} [] Line. Trade-off: ${tradeOff}. ${tail}`;
const manyKeys = (count) => Array.from({ length: count }, (_, i) => keyed(1000 + i, `key-${i} -> x-pick`));

test('Given keyed rulings beside a matching one, When a touched path matches, Then the index follows the path slice', () => {
  const register = registerOf(
    MATCHING,
    keyed(901, 'unread-output -> cut'),
    keyed(911, 'unread-output -> cut'),
    keyed(915, 'follow-up-timing -> fix-now'),
    keyed(922, 'follow-up-timing -> file'),
    keyed(930, 'helper-home -> shared', `${OWNER} Rejected: no.`),
  );

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(
    result.out,
    `${HEADER}\n${MATCHING}\n(5 rulings carry no paths — search ${REGISTER_FILE} by topic)\n`
      + `${INDEX_HEADER}\n- helper-home contested: shared vetoed R-930\n`
      + '- follow-up-timing contested: fix-now R-915 · file R-922\n- unread-output -> cut (R-901, R-911)\n',
  );
});

test('Given a keyed ruling, When no touched path matches, Then the index alone is printed', () => {
  const register = registerOf(MATCHING, keyed(901, 'unread-output -> cut'));

  const result = run({ register, stdin: 'src/other.js\n' });

  assert.equal(result.out, `${INDEX_HEADER}\n- unread-output -> cut (R-901)\n`);
});

test('Given two contested ids on one pick, When the index is printed, Then they are joined by a comma', () => {
  const register = registerOf(keyed(901, 'a-key -> x-pick'), keyed(902, 'a-key -> x-pick'), keyed(903, 'a-key -> y-pick'));

  const result = run({ register });

  assert.equal(result.out, `${INDEX_HEADER}\n- a-key contested: x-pick R-901, R-902 · y-pick R-903\n`);
});

test('Given as many keys as the cap, When the index is printed, Then no tail counts older keys', () => {
  const register = registerOf(...manyKeys(100));

  const result = run({ register });

  assert.equal(result.out.split('\n').length, 102);
  assert.ok(!result.out.includes('older keys'));
});

test('Given one key more than the cap, When the index is printed, Then the last line counts the older key', () => {
  const register = registerOf(...manyKeys(101));

  const result = run({ register });

  assert.ok(result.out.endsWith(`(1 older keys — search ${REGISTER_FILE} for "Trade-off:")\n`));
  assert.ok(!result.out.includes('- key-0 '));
});

test('Given a register path with a control character, When the older keys are counted, Then the path is escaped', () => {
  const register = registerOf(...manyKeys(101));

  const result = run({ register, argv: ['--register', 'a\u001bb'] });

  assert.ok(result.out.endsWith('(1 older keys — search a\\x1bb for "Trade-off:")\n'));
});

test('Given a read failure naming a control character, When main runs, Then the note escapes it', () => {
  const io = makeCaptureIo();
  const readFile = () => { throw new Error('a\u001bb'); };

  const code = main(['--register', REGISTER_FILE], io, { readFile, readStdin: () => 'src/a.js\n' });

  assert.equal(code, 0);
  assert.equal(io.stderr.joined(), 'craft-rulings-hint: a\\x1bb\n');
});

test('Given a matching ruling whose statement holds a C1 control and a bidi override, When the hint is printed, Then both are escaped', () => {
  const register = registerOf('- R-900 [src/a.js] Keep a\u009bb\u202e settled.');

  const result = run({ register, stdin: 'src/a.js\n' });

  assert.equal(result.out, `${HEADER}\n- R-900 [src/a.js] Keep a\\x9bb\\u{202e} settled.\n`);
});
