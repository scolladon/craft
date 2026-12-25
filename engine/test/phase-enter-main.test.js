/**
 * `phase-enter-main` — the entry of one phase in one call. Every child process is a fake
 * answer of the `run` double. Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/phase-enter-main.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';
import { removeScratchOf } from '../test-helpers/remove-scratch.js';

const RUN = 'demo';
const USAGE_EXIT = 2;

const LEDGER = '/tmp/a folder/demo.md';
const CALLER = 'aaaa1111';
const OTHER = 'bbbb2222';
const LOCATE = 'run-ledger.sh locate';
const APPEND = 'run-ledger.sh append';
const FAILED_EXIT = 1;
const REFUSED_EXIT = 3;

function nameOf(file, args) {
  if (file === 'git') return `git ${args[0]}`;
  const script = basename(args[0]);
  return script === 'run-ledger.sh' ? `${script} ${args[1]}` : script;
}
const answer = (stdout = '', code = 0, stderr = '') => ({ code, stdout, stderr });

function makeWorld({ answers = {}, ledger = [], files = {}, env = { CLAUDE_CODE_SESSION_ID: CALLER } } = {}) {
  const calls = [];
  const replies = { [LOCATE]: answer(`${RUN} ${LEDGER}\n`), ...answers };
  const run = (file, args, input = '') => {
    const name = nameOf(file, args);
    calls.push({ name, file, args, input });
    return replies[name] ?? answer();
  };
  const contents = { [LEDGER]: ledger.map((line) => `${line}\n`).join(''), ...files };
  const readFile = (path) => {
    if (!Object.hasOwn(contents, path)) throw new Error(`no such file: ${path}`);
    return contents[path];
  };
  const saved = [];
  const scratchFolder = () => ({
    standIn:`${SCRATCH}XXXXXX`,
    save(name, text) {
      saved.push({ name, text, callsBefore: calls.length });
      return `${SCRATCH}Ab12Cd/${name}.txt`;
    },
  });
  return { calls, saved, deps: { run, readFile, env, scratchFolder } };
}

const namesOf = (world) => world.calls.map((call) => call.name);
const callOf = (world, name) => world.calls.find((call) => call.name === name);
const SCRATCH = '/tmp/craft-enter.';
const CONTRACT = 'contract-assemble.js';
const SKILL = 'skill-text.sh';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PIECES = { [CONTRACT]: answer('CONTRACT\n'), [SKILL]: answer('SKILL\n') };

const outputOf = (status, blocks) => [`craft-enter: demo design ${status}`, ...blocks].join('\n');
const DESIGN_BLOCKS = [
  'craft-enter: printed below: contract, skill',
  '===== contract =====',
  'CONTRACT',
  '===== skill design =====',
  'SKILL',
  '',
];

const BAD_ARGUMENTS = [
  ['no argument', []],
  ['a run id alone', [RUN]],
  ['a run id with a separator', ['a;b', 'design']],
  ['a phase id with a separator', [RUN, 'a;b']],
  ['a phase id that climbs', [RUN, '../x']],
  ['a phase id that opens with a digit', [RUN, '1design']],
  ['a skill id with a separator', [RUN, 'design', '--skill', 'a;b']],
  ['a skill id that climbs', [RUN, 'design', '--skill', '../x']],
  ['an unknown flag', [RUN, 'design', '--verbose']],
  ['a trailing word', [RUN, 'design', 'extra']],
  ['a flag with no value', [RUN, 'design', '--skill']],
  ['a flag whose value is a flag', [RUN, 'design', '--manifest', '--inline']],
  ['an empty value', [RUN, 'design', '--path', '']],
  ['a descriptor read from stdin', [RUN, 'design', '--descriptor-json', '-']],
];

for (const [label, argv] of BAD_ARGUMENTS) {
  test(`Given ${label}, when phase-enter runs, then it prints the usage line, exits 2 and runs nothing`, () => {
    const world = makeWorld();
    const io = makeCaptureIo();
    const sut = main;

    const result = sut(argv, io, world.deps);

    assert.equal(result, USAGE_EXIT);
    assert.match(io.stderr.joined(), /^usage: phase-enter /);
    assert.equal(io.stdout.joined(), '');
    assert.deepEqual(world.calls, []);
  });
}

test('Given no open run, when phase-enter runs, then it says so, exits 1 and appends nothing', () => {
  const world = makeWorld({ answers: { [LOCATE]: answer('') } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, world.deps);

  assert.equal(result, FAILED_EXIT);
  assert.equal(io.stderr.joined(), 'craft-enter: no open run demo\n');
  assert.equal(io.stdout.joined(), '');
  assert.deepEqual(namesOf(world), [LOCATE]);
});

test('Given a locate that fails, when phase-enter runs, then its stderr is relayed and it exits 1', () => {
  const world = makeWorld({ answers: { [LOCATE]: answer('', 2, 'run-ledger: not trusted\n') } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, world.deps);

  assert.equal(result, FAILED_EXIT);
  assert.equal(io.stderr.joined(), 'run-ledger: not trusted\ncraft-enter: run-ledger.sh locate failed (exit 2)\n');
  assert.deepEqual(namesOf(world), [LOCATE]);
});

test('Given a ledger that cannot be read, when phase-enter runs, then it names the cause and exits 1', () => {
  const world = makeWorld({ answers: { [LOCATE]: answer('demo /tmp/absent.md\n') } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, world.deps);

  assert.equal(result, FAILED_EXIT);
  assert.equal(io.stderr.joined(), 'craft-enter: no such file: /tmp/absent.md\n');
});

const REFUSALS = [
  ['a run that waits at a boundary', ['demo design BOUNDARY(planning): compact'], 'the run waits at the boundary before planning'],
  ['a run another session holds', [`demo resolve SESSION: ${OTHER}`], 'another session holds the run'],
  ['a completed phase', ['demo design PHASE-DONE(design): ok'], 'design is already closed'],
  ['an auto-skipped phase', ['demo design auto-skip: design (none)'], 'design is already closed'],
];

for (const [label, ledger, reason] of REFUSALS) {
  test(`Given ${label}, when phase-enter runs, then it gives the reason, exits 3 and appends nothing`, () => {
    const world = makeWorld({ ledger });
    const io = makeCaptureIo();
    const sut = main;

    const result = sut([RUN, 'design'], io, world.deps);

    assert.equal(result, REFUSED_EXIT);
    assert.equal(io.stderr.joined(), `craft-enter: ${reason}\n`);
    assert.equal(io.stdout.joined(), '');
    assert.deepEqual(namesOf(world), [LOCATE]);
  });
}

test('Given a phase outside the effective list, when phase-enter runs, then it exits 2 and appends nothing', () => {
  const world = makeWorld({ ledger: ['demo resolve EFFECTIVE: planning,implementation'] });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, world.deps);

  assert.equal(result, USAGE_EXIT);
  assert.equal(io.stderr.joined(), 'craft-enter: design is not in the effective list of the run\n');
  assert.equal(io.stdout.joined(), '');
  assert.deepEqual(namesOf(world), [LOCATE]);
});

test('Given a phase that has not started, when phase-enter runs, then it appends one start last and prints the blocks', () => {
  const world = makeWorld({ answers: PIECES });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design', '--skill', 'design'], io, world.deps);

  assert.equal(result, 0);
  assert.equal(io.stdout.joined(), outputOf('started', DESIGN_BLOCKS));
  assert.equal(io.stdout.writes.length, 1);
  assert.equal(namesOf(world).filter((name) => name === APPEND).length, 1);
  assert.equal(namesOf(world).at(-1), APPEND);
  const append = callOf(world, APPEND);
  assert.deepEqual(append.args, [join(ROOT, 'scripts', 'run-ledger.sh'), 'append', RUN, 'design']);
  assert.equal(append.input, 'PHASE-START(design):\n');
});

test('Given the phase in flight, when phase-enter runs, then it appends nothing and prints the same blocks as resumed', () => {
  const world = makeWorld({ answers: PIECES, ledger: ['demo design PHASE-START(design): 2026-01-01T00:00:00Z'] });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design', '--skill', 'design'], io, world.deps);

  assert.equal(result, 0);
  assert.equal(io.stdout.joined(), outputOf('resumed', DESIGN_BLOCKS));
  assert.equal(namesOf(world).includes(APPEND), false);
});

const ENTERED_SESSIONS = [
  ['a session line of the caller', [`demo resolve SESSION: ${CALLER}`], { CLAUDE_CODE_SESSION_ID: CALLER }],
  ['no session line and no session id', [], {}],
];

for (const [label, ledger, env] of ENTERED_SESSIONS) {
  test(`Given ${label}, when phase-enter runs, then it enters`, () => {
    const world = makeWorld({ ledger, env });
    const io = makeCaptureIo();
    const sut = main;

    const result = sut([RUN, 'design'], io, world.deps);

    assert.equal(result, 0);
  });
}

test('Given no skill flag, when phase-enter runs, then no skill is read', () => {
  const world = makeWorld({ answers: PIECES });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design'], io, world.deps);

  assert.equal(namesOf(world).includes(SKILL), false);
  assert.match(io.stdout.joined(), /craft-enter: printed below: contract\n/);
});

test('Given inline, a manifest and a descriptor file, when phase-enter runs, then the contract gets them unchanged', () => {
  const world = makeWorld({ answers: PIECES, files: { 'my manifest.md': '' } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--inline', '--manifest', 'my manifest.md', '--descriptor-json', 'd.json'], io, world.deps);

  const contract = callOf(world, CONTRACT);
  assert.equal(contract.file, process.execPath);
  assert.deepEqual(contract.args, [
    join(ROOT, 'engine', 'bin', CONTRACT), '--descriptor-id', 'design',
    '--manifest', 'my manifest.md', '--inline', '--descriptor-json', 'd.json',
  ]);
});

test('Given a skill, when phase-enter runs, then the skill script runs through bash', () => {
  const world = makeWorld({ answers: PIECES });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--skill', 'design'], io, world.deps);

  const skill = callOf(world, SKILL);
  assert.equal(skill.file, 'bash');
  assert.deepEqual(skill.args, [join(ROOT, 'scripts', SKILL), 'design']);
});

const FAILING_PIECES = [
  ['the contract', CONTRACT, CONTRACT],
  ['the skill text', SKILL, SKILL],
  ['the append', APPEND, APPEND],
];

for (const [label, script, named] of FAILING_PIECES) {
  test(`Given ${label} fails, when phase-enter runs, then its stderr is relayed, stdout stays empty and it exits 1`, () => {
    const world = makeWorld({ answers: { ...PIECES, [script]: answer('partial\n', 2, 'broken\n') } });
    const io = makeCaptureIo();
    const sut = main;

    const result = sut([RUN, 'design', '--skill', 'design'], io, world.deps);

    assert.equal(result, FAILED_EXIT);
    assert.equal(io.stderr.joined(), `broken\ncraft-enter: ${named} failed (exit 2)\n`);
    assert.equal(io.stdout.joined(), '');
    assert.equal(namesOf(world).includes(APPEND), script === APPEND);
  });
}

const LESSONS = 'lessons-hint.js';
const RULINGS = 'rulings-hint.js';
const OWNER = 'owner-hint.js';
const HINT_NAMES = [LESSONS, RULINGS, OWNER];
const HINTS = {
  ...PIECES,
  [LESSONS]: answer('LESSONS\n'),
  [RULINGS]: answer('RULINGS\n'),
  [OWNER]: answer('OWNER\n'),
};
const binOf = (name) => join(ROOT, 'engine', 'bin', name);

const HINT_TABLE = [
  ['requirements', HINT_NAMES],
  ['design', HINT_NAMES],
  ['decisions', [LESSONS, RULINGS]],
  ['planning', [LESSONS, RULINGS]],
  ['implementation', [LESSONS]],
];

for (const [phase, hints] of HINT_TABLE) {
  test(`Given the ${phase} phase, when phase-enter runs, then it asks for ${hints.join(', ')}`, () => {
    const world = makeWorld();
    const io = makeCaptureIo();
    const sut = main;

    sut([RUN, phase], io, world.deps);

    assert.deepEqual(namesOf(world).filter((name) => HINT_NAMES.includes(name)), hints);
  });
}

test('Given no manifest, when phase-enter runs, then the hints get the default places and the owner hint gets nothing', () => {
  const world = makeWorld();
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design'], io, world.deps);

  assert.deepEqual(callOf(world, LESSONS).args, [binOf(LESSONS), '--phase', 'design', '--max', '3', '--dir', 'docs/lessons']);
  assert.deepEqual(callOf(world, RULINGS).args, [binOf(RULINGS), '--register', 'docs/RULINGS.md']);
  assert.deepEqual(callOf(world, OWNER).args, [binOf(OWNER)]);
  assert.equal(callOf(world, OWNER).input, '');
});

test('Given a manifest with paths and a lesson count, when phase-enter runs, then the hints get its values', () => {
  const manifest = '---\npaths:\n  lessons: notes/lessons\n  rulings: notes/R.md\nlessons:\n  max_injected: 7\n---\n';
  const world = makeWorld({ files: { 'w.md': manifest } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--manifest', 'w.md'], io, world.deps);

  assert.deepEqual(callOf(world, LESSONS).args, [binOf(LESSONS), '--phase', 'design', '--max', '7', '--dir', 'notes/lessons']);
  assert.deepEqual(callOf(world, RULINGS).args, [binOf(RULINGS), '--register', 'notes/R.md']);
});

test('Given an empty manifest, when phase-enter runs, then the hints get the default places', () => {
  const world = makeWorld({ files: { 'w.md': '' } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'planning', '--manifest', 'w.md'], io, world.deps);

  assert.deepEqual(callOf(world, RULINGS).args, [binOf(RULINGS), '--register', 'docs/RULINGS.md']);
});

test('Given a lesson count of zero, when phase-enter runs, then the lessons are not asked for', () => {
  const world = makeWorld({ files: { 'w.md': '---\nlessons:\n  max_injected: 0\n---\n' } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design', '--manifest', 'w.md'], io, world.deps);

  assert.equal(result, 0);
  assert.equal(namesOf(world).includes(LESSONS), false);
  assert.equal(io.stdout.joined(), 'craft-enter: demo design started\ncraft-enter: printed below: nothing\n');
});

test('Given changed files and extra paths, when phase-enter runs, then each hint reads both, one path per line', () => {
  const world = makeWorld({ answers: { 'git diff': answer('a.js\nb c.js\n') } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--path', 'x.js', '--path', 'a.js'], io, world.deps);

  assert.deepEqual(callOf(world, 'git diff').args, ['diff', '--no-ext-diff', '--name-only', 'origin/HEAD...HEAD']);
  assert.equal(callOf(world, LESSONS).input, 'a.js\nb c.js\nx.js\n');
  assert.equal(callOf(world, RULINGS).input, 'a.js\nb c.js\nx.js\n');
});

const GIT_FAILURES = [
  ['no base revision', 'git rev-parse', answer('', 1), 'no resolvable base revision (tried origin/HEAD, main, master)'],
  ['a diff that fails', 'git diff', answer('', 128, 'fatal: bad object\n'), 'fatal: bad object'],
  ['a diff that fails in silence', 'git diff', answer('', 1), 'git diff exited 1'],
];

for (const [label, call, reply, cause] of GIT_FAILURES) {
  test(`Given ${label}, when phase-enter runs, then it notes it and the touched set is the path list`, () => {
    const world = makeWorld({ answers: { [call]: reply } });
    const io = makeCaptureIo();
    const sut = main;

    const result = sut([RUN, 'design', '--path', 'x.js'], io, world.deps);

    assert.equal(result, 0);
    assert.equal(io.stderr.joined(), `craft-enter: touched paths not read from git: ${cause}\n`);
    assert.equal(callOf(world, LESSONS).input, 'x.js\n');
  });
}

test('Given every hint answers, when phase-enter runs, then the blocks are in order and the rulings are saved and named', () => {
  const world = makeWorld({ answers: HINTS });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--skill', 'design'], io, world.deps);

  assert.equal(io.stdout.joined(), outputOf('started', [
    'craft-enter: rulings saved, read it whole: /tmp/craft-enter.Ab12Cd/rulings.txt (8 characters)',
    'craft-enter: printed below: contract, lessons, owner, skill',
    '===== contract =====', 'CONTRACT',
    '===== lessons =====', 'LESSONS',
    '===== owner =====', 'OWNER',
    '===== skill design =====', 'SKILL',
    '',
  ]));
  assert.deepEqual(world.saved, [{ name: 'rulings', text: 'RULINGS\n', callsBefore: world.calls.length - 1 }]);
  assert.equal(namesOf(world).at(-1), APPEND);
});

const ADVISORY_REPLIES = [
  ['fails', answer('partial\n', 2, 'note from the hint\n')],
  ['only notes', answer('', 0, 'note from the hint\n')],
];

for (const [label, reply] of ADVISORY_REPLIES) {
  test(`Given a hint that ${label}, when phase-enter runs, then the note is relayed and there is no block`, () => {
    const world = makeWorld({ answers: { ...PIECES, [RULINGS]: reply } });
    const io = makeCaptureIo();
    const sut = main;

    const result = sut([RUN, 'planning'], io, world.deps);

    assert.equal(result, 0);
    assert.equal(io.stderr.joined(), 'note from the hint\n');
    assert.equal(io.stdout.joined(), 'craft-enter: demo planning started\ncraft-enter: printed below: contract\n===== contract =====\nCONTRACT\n');
  });
}

test('Given a contract over the limit, when phase-enter runs, then it is saved and named', () => {
  const contract = `${'c'.repeat(28_000)}\n`;
  const world = makeWorld({ answers: { [CONTRACT]: answer(contract) } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design'], io, world.deps);

  assert.match(io.stdout.joined(), /craft-enter: contract saved, read it whole: \/tmp\/craft-enter\.Ab12Cd\/contract\.txt \(28001 characters\)\n/);
  assert.deepEqual(world.saved.map(({ name }) => name), ['contract']);
});

test('Given a skill that does not fit, when phase-enter runs, then it is left out with its print call', () => {
  const world = makeWorld({ answers: { ...PIECES, [SKILL]: answer(`${'s'.repeat(28_000)}\n`) } });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design', '--skill', 'design'], io, world.deps);

  assert.match(io.stdout.joined(), /craft-enter: skill left out, print it in a call of its own: skill-text\.sh design\n/);
  assert.equal(io.stdout.joined().includes('===== skill design ====='), false);
  assert.deepEqual(world.saved, []);
});

test('Given a file that cannot be saved, when phase-enter runs, then it names the cause, records and prints nothing and exits 1', () => {
  const world = makeWorld({ answers: HINTS });
  const scratchFolder = () => ({ standIn:SCRATCH, save: () => { throw new Error('disk full'); } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, { ...world.deps, scratchFolder });

  assert.equal(result, FAILED_EXIT);
  assert.equal(io.stderr.joined(), 'craft-enter: disk full\n');
  assert.equal(io.stdout.joined(), '');
  assert.equal(namesOf(world).includes(APPEND), false);
});

test('Given a bad request, when phase-enter runs, then the usage line names every flag', () => {
  const world = makeWorld();
  const io = makeCaptureIo();
  const sut = main;

  sut([], io, world.deps);

  assert.equal(io.stderr.joined(), 'usage: phase-enter <run-id> <phase-id> [--skill <id>] [--manifest <path>]'
    + ' [--inline] [--descriptor-json <path>] [--path <repo-path>]...\n');
});

test('Given no optional flag, when phase-enter runs, then the contract gets the phase id alone', () => {
  const world = makeWorld({ answers: PIECES });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'design'], io, world.deps);

  assert.deepEqual(callOf(world, CONTRACT).args, [binOf(CONTRACT), '--descriptor-id', 'design']);
});

test('Given an empty SESSION line and a session with no id, when phase-enter runs, then it enters', () => {
  const world = makeWorld({ ledger: ['demo resolve SESSION: '], env: {} });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, world.deps);

  assert.equal(result, 0);
  assert.equal(io.stderr.joined(), '');
});

test('Given a manifest with no lessons section, when phase-enter runs, then the lessons keep the default count', () => {
  const world = makeWorld({ files: { 'w.md': '---\npaths:\n  rulings: notes/R.md\n---\n' } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design', '--manifest', 'w.md'], io, world.deps);

  assert.equal(result, 0);
  assert.equal(callOf(world, LESSONS).args.includes('3'), true);
});

test('Given a phase with no rulings hint, when phase-enter runs, then no rulings file is saved or named', () => {
  const world = makeWorld({ answers: PIECES });
  const io = makeCaptureIo();
  const sut = main;

  sut([RUN, 'implementation'], io, world.deps);

  assert.deepEqual(world.saved, []);
  assert.equal(io.stdout.joined().includes('rulings'), false);
});

test('Given only a run double, when phase-enter runs, then it reads the disk, the environment and a scratch folder', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'craft-enter-deps-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const ledger = join(folder, 'demo.md');
  writeFileSync(ledger, `demo resolve SESSION: ${process.env.CLAUDE_CODE_SESSION_ID ?? ''}\n`);
  const world = makeWorld({ answers: { ...HINTS, [LOCATE]: answer(`${RUN} ${ledger}\n`) } });
  const io = makeCaptureIo();
  const sut = main;

  const result = sut([RUN, 'design'], io, { run: world.deps.run });

  assert.equal(result, 0, io.stderr.joined());
  const [, saved] = io.stdout.joined().match(/rulings saved, read it whole: (\S.*) \(8 characters\)/);
  t.after(() => removeScratchOf(saved, 'craft-enter.'));
  assert.equal(saved.startsWith(join(tmpdir(), 'craft-enter.')), true, saved);
  assert.equal(readFileSync(saved, 'utf8'), 'RULINGS\n');
});
