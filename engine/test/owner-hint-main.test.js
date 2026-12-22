import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../src/owner-hint-main.js';
import { parseBasis } from '../src/precedents.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';
import { seeded, oneOf } from '../test-helpers/seeded-random.js';

const USAGE = 'usage: owner-hint (no argument: CRAFT_USER_DOCTRINE names the file)\n';
const PATH = '/invented/doctrine.md';
const NOTE = 'craft-owner-hint: ';

const named = (value) => ({ CRAFT_USER_DOCTRINE: value });
const unexpected = (name) => () => {
  throw new Error(`${name} must not be called`);
};

function run(argv, deps) {
  const io = makeCaptureIo();
  const status = main(argv, io, deps);
  return { status, stdout: io.stdout.joined(), stderr: io.stderr.joined() };
}

test('Given an argument and a set variable, When main runs, Then it prints the usage, exits 2 and reads nothing', () => {
  const sut = run;

  const result = sut(['extra'], { env: named(PATH), isFile: unexpected('isFile'), readFile: unexpected('readFile') });

  assert.deepEqual(result, { status: 2, stdout: '', stderr: USAGE });
});

for (const [label, env] of [['unset', {}], ['empty', named('')]]) {
  test(`Given the variable ${label}, When main runs, Then it is silent, exits 0 and looks for no file`, () => {
    const sut = run;

    const result = sut([], { env, isFile: unexpected('isFile'), readFile: unexpected('readFile') });

    assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
  });
}

for (const value of ['notes.md', '~/notes.md', ' ']) {
  test(`Given the relative value ${JSON.stringify(value)}, When main runs, Then it notes it and looks for no file`, () => {
    const sut = run;

    const result = sut([], { env: named(value), isFile: unexpected('isFile'), readFile: unexpected('readFile') });

    assert.deepEqual(result, { status: 0, stdout: '', stderr: `${NOTE}CRAFT_USER_DOCTRINE is not an absolute path; ignored\n` });
  });
}

test('Given a path that is no regular file, When main runs, Then it notes it and reads nothing', () => {
  const sut = run;

  const result = sut([], { env: named(PATH), isFile: () => false, readFile: unexpected('readFile') });

  assert.deepEqual(result, { status: 0, stdout: '', stderr: `${NOTE}CRAFT_USER_DOCTRINE names no readable file; ignored\n` });
});

test('Given a read that throws, When main runs, Then the note holds the error code and not the path', () => {
  const sut = run;
  const readFile = (path) => {
    throw Object.assign(new Error(`EACCES: permission denied, open '${path}'`), { code: 'EACCES' });
  };

  const result = sut([], { env: named(PATH), isFile: () => true, readFile });

  assert.deepEqual(result, { status: 0, stdout: '', stderr: `${NOTE}CRAFT_USER_DOCTRINE names no readable file (EACCES); ignored\n` });
});

test('Given a read that throws an error with no code, When main runs, Then the note holds no part of its message', () => {
  const sut = run;
  const readFile = (path) => {
    throw new Error(`cannot open '${path}'`);
  };

  const result = sut([], { env: named(PATH), isFile: () => true, readFile });

  assert.deepEqual(result, { status: 0, stdout: '', stderr: `${NOTE}CRAFT_USER_DOCTRINE names no readable file; ignored\n` });
});

const HEADER = 'Owner principles (rank options with these):';
const NO_PUBLIC_LINE = `${NOTE}the user doctrine holds no PUBLIC line\n`;
const REFUSED_PHRASE = 'see the file, please';

const marked = (rule) => `PUBLIC: ${rule}`;
const numberedRules = (count) => Array.from({ length: count }, (_, i) => `invented rule ${i + 1}`);
const printed = (rules) => [HEADER, ...rules.map((rule) => `- OWNER(${rule})`)].map((line) => `${line}\n`).join('');
const refusedNote = (line) => `${NOTE}line ${line}: not a publishable rule; left out\n`;
const attachedNote = (line) => `${NOTE}line ${line}: needs a blank line above it; left out\n`;
const unplacedNote = (line, count) => `${NOTE}line ${line}: a markdown reader may hide or fence what follows; PUBLIC lines left out: ${count}\n`;
const ACCENTED_RULE = '\u00e9tat partag\u00e9';

const readLines = (lines) =>
  run([], { env: named(PATH), isFile: () => true, readFile: () => `${lines.join('\n')}\n` });

test('Given two public rules, When main runs, Then it prints the header and both rules', () => {
  const sut = readLines;

  const result = sut([marked('types over runtime checks'), 'a private line', '', marked('small functions')]);

  assert.deepEqual(result, {
    status: 0,
    stdout: 'Owner principles (rank options with these):\n- OWNER(types over runtime checks)\n- OWNER(small functions)\n',
    stderr: '',
  });
});

test('Given no marked line, When main runs, Then it notes it and prints no header', () => {
  const sut = readLines;

  const result = sut(['a private line']);

  assert.deepEqual(result, { status: 0, stdout: '', stderr: NO_PUBLIC_LINE });
});

test('Given one rule and two refused lines, When main runs, Then it prints the rule and names both line numbers', () => {
  const sut = readLines;

  const result = sut([marked(REFUSED_PHRASE), '', marked('small functions'), 'a private line', marked(REFUSED_PHRASE)]);

  assert.deepEqual(result, { status: 0, stdout: printed(['small functions']), stderr: refusedNote(1) + refusedNote(5) });
});

test('Given as many rules as refused lines, When main runs, Then it prints the rule and notes the refused line', () => {
  const sut = readLines;

  const result = sut([marked('small functions'), '', marked(REFUSED_PHRASE)]);

  assert.deepEqual(result, { status: 0, stdout: printed(['small functions']), stderr: refusedNote(3) });
});

test('Given as many rules as attached lines, When main runs, Then it prints the rule and notes the attached line', () => {
  const sut = readLines;

  const result = sut([marked('small functions'), 'a private line', marked('early returns')]);

  assert.deepEqual(result, { status: 0, stdout: printed(['small functions']), stderr: attachedNote(3) });
});

test('Given refused lines alone, When main runs, Then it prints the notes only', () => {
  const sut = readLines;

  const result = sut([marked(REFUSED_PHRASE)]);

  assert.deepEqual(result, { status: 0, stdout: '', stderr: refusedNote(1) });
});

test('Given a marked line right below a private line, When main runs, Then it prints no rule and notes the line that needs a blank line', () => {
  const sut = readLines;

  const result = sut(['a private line', marked('small functions')]);

  assert.deepEqual(result, { status: 0, stdout: '', stderr: attachedNote(2) });
});

test('Given marked lines below a fence that cannot be placed, When main runs, Then it prints the rules above it and notes the line and the count', () => {
  const sut = readLines;

  const result = sut([marked('small functions'), '- ```', '  ```', '```', marked('early returns'), '```', marked('no dead code')]);

  assert.deepEqual(result, { status: 0, stdout: printed(['small functions']), stderr: unplacedNote(2, 2) });
});

test('Given only marked lines below a fence that cannot be placed, When main runs, Then one note names them and no rule is printed', () => {
  const sut = readLines;

  const result = sut(['  ```', marked('small functions')]);

  assert.deepEqual(result, { status: 0, stdout: '', stderr: unplacedNote(1, 1) });
});

test('Given 20 rules, When main runs, Then it prints them all with no note', () => {
  const sut = readLines;
  const rules = numberedRules(20);

  const result = sut(rules.map(marked));

  assert.deepEqual(result, { status: 0, stdout: printed(rules), stderr: '' });
});

test('Given 21 rules, When main runs, Then it prints the first 20 in order and notes one over the cap', () => {
  const sut = readLines;
  const rules = numberedRules(21);

  const result = sut(rules.map(marked));

  assert.deepEqual(result, {
    status: 0,
    stdout: printed(rules.slice(0, 20)),
    stderr: `${NOTE}1 rules over the cap of 20; left out\n`,
  });
});

test('Given 21 rules and one refused line, When main runs, Then the refused note comes before the cap note', () => {
  const sut = readLines;

  const result = sut([...numberedRules(21), REFUSED_PHRASE].map(marked));

  assert.equal(result.stderr, `${refusedNote(22)}${NOTE}1 rules over the cap of 20; left out\n`);
});

const tmpDirs = [];
after(() => tmpDirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function temporaryDir() {
  const dir = mkdtempSync(join(tmpdir(), 'owner-hint-'));
  tmpDirs.push(dir);
  return dir;
}

test('Given 21 rules, a refused line, an attached one and an unplaced one, When main runs, Then the notes come in that order and the cap note comes last', () => {
  const sut = readLines;
  const lines = [...numberedRules(21).map(marked), marked(REFUSED_PHRASE), 'a private line', marked('early returns'), '- ```', marked('small functions')];

  const result = sut(lines);

  assert.equal(result.stderr, `${refusedNote(22)}${attachedNote(24)}${unplacedNote(25, 1)}${NOTE}1 rules over the cap of 20; left out\n`);
});

test('Given a real file with an accented rule and only the environment injected, When main runs, Then it prints the hint', () => {
  const sut = run;
  const file = join(temporaryDir(), 'doctrine.md');
  writeFileSync(file, `${marked(ACCENTED_RULE)}\n`);

  const result = sut([], { env: named(file) });

  assert.deepEqual(result, { status: 0, stdout: printed([ACCENTED_RULE]), stderr: '' });
});

test('Given a directory and only the environment injected, When main runs, Then it notes no readable file', () => {
  const sut = run;

  const result = sut([], { env: named(temporaryDir()) });

  assert.deepEqual(result, { status: 0, stdout: '', stderr: `${NOTE}CRAFT_USER_DOCTRINE names no readable file; ignored\n` });
});

const SEED = 41;
const RANDOM_FILES = 300;
const MAX_CHUNKS = 30;
const ACCEPTED = ['types over runtime checks', "don't mix the layers", 'test-first over test-after', 'small functions'];
const LETTERS = 'abcdefghij';
const OUTCOMES = ['read', 'missing', 'throws', 'relative'];

// A fixed-width tail of letters keeps each sentinel unique and no sentinel a prefix of another.
const sentinel = (index) => `zq${[...String(index).padStart(6, '0')].map((digit) => LETTERS[digit]).join('')}`;

const CHUNKS = [
  ...ACCEPTED.map((rule) => () => [marked(rule)]),
  (secret) => [marked(`${secret()}.`)],
  (secret) => [marked(`see ${secret()}/notes`)],
  (secret) => ['```', marked(secret()), secret(), '```'],
  // a markdown reader shows this mark inside a fenced block, below a list item's own fence
  (secret) => ['- ```', '  ```', '```', marked(secret()), '```'],
  (secret) => [`  ${marked(secret())}`],
  (secret) => [`a private line about ${secret()}`],
];

function randomCase(random, nextSecret) {
  const secrets = [];
  const secret = () => {
    secrets.push(nextSecret());
    return secrets.at(-1);
  };
  const chunks = Array.from({ length: Math.floor(random() * MAX_CHUNKS) }, () => oneOf(CHUNKS, random)(secret));
  const file = secret();
  return { content: `${chunks.flat().join('\n')}\n`, file, secrets, outcome: oneOf(OUTCOMES, random) };
}

function randomCases() {
  const random = seeded(SEED);
  let count = 0;
  const nextSecret = () => sentinel((count += 1));
  return Array.from({ length: RANDOM_FILES }, () => randomCase(random, nextSecret));
}

function runCase({ content, file, outcome }) {
  const path = `/invented/${file}/doctrine.md`;
  const readFile = () => {
    if (outcome === 'throws') throw Object.assign(new Error(`EACCES: permission denied, open '${path}'`), { code: 'EACCES' });
    return content;
  };
  const value = outcome === 'relative' ? `${file}/doctrine.md` : path;
  return run([], { env: named(value), isFile: () => outcome !== 'missing', readFile });
}

test('Given random files and outcomes, When main runs, Then no private, refused or fenced text and no path is printed', () => {
  const cases = randomCases();
  const sut = runCase;

  const result = cases.map((entry) => ({ entry, ...sut(entry) }));

  const leaks = result.flatMap(({ entry, stdout, stderr }) => entry.secrets.filter((secret) => `${stdout}${stderr}`.includes(secret)));
  assert.deepEqual(leaks, []);
  assert.ok(result.some(({ stdout }) => stdout.includes('- OWNER(')), 'no run printed a rule');
  assert.ok(result.some(({ stderr }) => stderr.includes('not a publishable rule')), 'no run refused a line');
  assert.ok(result.some(({ stderr }) => stderr.includes('PUBLIC lines left out')), 'no run left an unplaced line out');
});

test('Given random files, When the printed rule lines are parsed as bases, Then each one is a single owner basis', () => {
  const cases = randomCases();
  const sut = runCase;

  const result = cases
    .flatMap((entry) => sut(entry).stdout.split('\n'))
    .filter((line) => line.startsWith('- '))
    .map((line) => parseBasis(line.slice('- '.length)));

  assert.ok(result.length > 0);
  assert.deepEqual(result.filter((basis) => basis?.length !== 1 || basis[0].kind !== 'owner'), []);
});
