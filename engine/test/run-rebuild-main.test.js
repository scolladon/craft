/**
 * `run-rebuild-main` — the rebuild of a run in one call. Every child process is a fake
 * answer of the `run` double. Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { main } from '../src/run-rebuild-main.js';
import { mulberry32 } from '../test-helpers/git-differential-harness.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';
import { removeScratchOf } from '../test-helpers/remove-scratch.js';

const RUN = 'demo';
const NEXT = 'implementation';
const OUTCOME = 'compacted 251000->61000';
const STDIN = `${OUTCOME}\n`;
const CALLER = 'aaaa1111';
const OTHER = 'bbbb2222';
const LEDGER = '/tmp/a folder/demo.md';
const CROSSED_LINE = `demo@2026-01-01T00:00:00Z ${LEDGER}`;
const SCRATCH = '/tmp/craft-rebuild.';
const LOCATE = 'run-ledger.sh locate';
const CROSS = 'run-ledger.sh cross';
const APPEND = 'run-ledger.sh append';
const USAGE_EXIT = 2;
const FAILED_EXIT = 1;
const REFUSED_EXIT = 3;

function nameOf(file, args) {
  const script = basename(args[0]);
  return script === 'run-ledger.sh' ? `${script} ${args[1]}` : script;
}
const answer = (stdout = '', code = 0, stderr = '') => ({ code, stdout, stderr });

function makeWorld({ answers = {}, ledger = [], env = { CLAUDE_CODE_SESSION_ID: CALLER }, files = [] } = {}) {
  const calls = [];
  const replies = {
    [LOCATE]: answer(`${RUN} ${LEDGER}\n`),
    [CROSS]: answer(`${CROSSED_LINE}\n`),
    ...answers,
  };
  const run = (file, args, input = '') => {
    const name = nameOf(file, args);
    calls.push({ name, file, args, input });
    return replies[name] ?? answer();
  };
  const contents = { [LEDGER]: ledger.map((line) => `${line}\n`).join('') };
  const readFile = (path) => {
    if (!Object.hasOwn(contents, path)) throw new Error(`no such file: ${path}`);
    return contents[path];
  };
  const saved = [];
  const scratchFolder = () => ({
    standIn:`${SCRATCH}XXXXXX`,
    save(name, text) {
      saved.push({ name, text });
      return `${SCRATCH}Ab12Cd/${name}.txt`;
    },
  });
  const isFile = (path) => files.includes(path);
  return { calls, saved, deps: { run, readFile, env, scratchFolder, isFile } };
}

function makeIo(input = STDIN) {
  const reads = [];
  const readStdin = () => {
    reads.push(input);
    return input;
  };
  return { ...makeCaptureIo(), reads, readStdin };
}

const namesOf = (world) => world.calls.map((call) => call.name);
const callOf = (world, name) => world.calls.find((call) => call.name === name);
const appendsOf = (world) => world.calls.filter((call) => call.name === APPEND);
const session = (id) => `demo resolve SESSION: ${id}`;
const forgedSession = (id) => `demo review SESSION: ${id}`;

const BAD_ARGUMENTS = [
  ['no argument', []],
  ['a run id with a separator', ['a;b']],
  ['a run id that climbs', ['../x']],
  ['an unknown flag', [RUN, '--verbose']],
  ['an unknown flag before a phase id', [RUN, '--verbose', NEXT]],
  ['a trailing word', [RUN, 'extra']],
  ['a --cross with no phase', [RUN, '--cross']],
  ['a phase id with a separator', [RUN, '--cross', 'a;b']],
  ['a word after the phase', [RUN, '--cross', NEXT, 'extra']],
];

for (const [label, argv] of BAD_ARGUMENTS) {
  test(`Given ${label}, when run-rebuild runs, then it prints the usage line, exits 2 and runs nothing`, () => {
    const world = makeWorld();
    const io = makeIo();
    const sut = main;

    const result = sut(argv, io, world.deps);

    assert.equal(result, USAGE_EXIT);
    assert.match(io.stderr.joined(), /^usage: run-rebuild /);
    assert.equal(io.stdout.joined(), '');
    assert.deepEqual(world.calls, []);
    assert.deepEqual(io.reads, []);
  });
}

const CROSS_EXITS = [
  [1, FAILED_EXIT],
  [2, USAGE_EXIT],
  [3, REFUSED_EXIT],
  [127, FAILED_EXIT],
];

for (const [code, expected] of CROSS_EXITS) {
  test(`Given a cross that exits ${code}, when run-rebuild crosses, then it exits ${expected} with nothing else run`, () => {
    const world = makeWorld({ answers: { [CROSS]: answer('', code, 'cross: refused\n') } });
    const io = makeIo();
    const sut = main;

    const result = sut([RUN, '--cross', NEXT], io, world.deps);

    assert.equal(result, expected);
    assert.equal(io.stdout.joined(), '');
    assert.equal(io.stderr.joined(), `cross: refused\ncraft-rebuild: nothing crossed (exit ${code})\n`);
    assert.deepEqual(namesOf(world), [CROSS]);
    assert.equal(callOf(world, CROSS).input, STDIN);
    assert.deepEqual(callOf(world, CROSS).args.slice(1), ['cross', RUN, NEXT]);
  });
}

test('Given an unreadable stdin, when run-rebuild crosses, then it exits 1 with nothing run', () => {
  const world = makeWorld();
  const io = { ...makeIo(), readStdin: () => { throw new Error('closed'); } };
  const sut = main;

  const result = sut([RUN, '--cross', NEXT], io, world.deps);

  assert.equal(result, FAILED_EXIT);
  assert.equal(io.stderr.joined(), 'craft-rebuild: closed\n');
  assert.deepEqual(world.calls, []);
});

test('Given a crossing by a copy of the session, when run-rebuild crosses, then one SESSION line is appended', () => {
  const world = makeWorld({ ledger: [session(OTHER)] });
  const io = makeIo();
  const sut = main;

  sut([RUN, '--cross', NEXT], io, world.deps);

  assert.doesNotMatch(io.stderr.joined(), /append failed/);
  assert.equal(appendsOf(world).length, 1);
  assert.deepEqual(appendsOf(world)[0].args.slice(1), ['append', RUN, 'resolve']);
  assert.equal(appendsOf(world)[0].input, `SESSION: ${CALLER}\n`);
});

const HOLDERS = [
  ['a run held by this session', [session(OTHER), session(CALLER)]],
  ['a run with no SESSION line', []],
  ['a run of another id that names another session', ['other resolve SESSION: bbbb2222']],
  ['a run held by this session and a SESSION line of another phase', [session(CALLER), forgedSession(OTHER)]],
];

for (const [label, ledger] of HOLDERS) {
  test(`Given ${label}, when run-rebuild crosses, then no SESSION line is appended`, () => {
    const world = makeWorld({ ledger });
    const io = makeIo();
    const sut = main;

    sut([RUN, '--cross', NEXT], io, world.deps);

    assert.deepEqual(appendsOf(world), []);
  });
}

const SKILL = 'skill-text.sh';
const SECTION = { [SKILL]: answer('SECTION\n') };
const SECTION_BLOCK = 'craft-rebuild: printed below: rebuild\n===== rebuild =====\nSECTION\n';

test('Given no open ledger, when run-rebuild runs, then it says so, prints the section and exits 0', () => {
  const world = makeWorld({ answers: { ...SECTION, [LOCATE]: answer('') } });
  const io = makeIo();
  const sut = main;

  const result = sut([RUN], io, world.deps);

  assert.equal(result, 0);
  assert.equal(
    io.stdout.joined(),
    `craft-rebuild: demo has no open ledger, follow Closed run\n${SECTION_BLOCK}`,
  );
  assert.deepEqual(namesOf(world), [LOCATE, SKILL]);
  assert.deepEqual(callOf(world, SKILL).args.slice(1), ['run', 'rebuild', 'load']);
});

const OTHER_HOLDERS = [
  ['another session on the ledger', [session(CALLER), session(OTHER)], { CLAUDE_CODE_SESSION_ID: CALLER }],
  ['an empty SESSION line and a session with an id', [session('')], { CLAUDE_CODE_SESSION_ID: CALLER }],
  ['a SESSION line and a session with no id', [session(OTHER)], {}],
  [
    'another session on the ledger and a SESSION line of another phase',
    [session(OTHER), forgedSession(CALLER)],
    { CLAUDE_CODE_SESSION_ID: CALLER },
  ],
];

for (const [label, ledger, env] of OTHER_HOLDERS) {
  test(`Given ${label}, when run-rebuild runs, then it exits 3 and writes nothing`, () => {
    const world = makeWorld({ answers: SECTION, ledger, env });
    const io = makeIo();
    const sut = main;

    const result = sut([RUN], io, world.deps);

    assert.equal(result, REFUSED_EXIT);
    assert.equal(io.stdout.joined(), '');
    assert.match(io.stderr.joined(), /^craft-rebuild: another session holds the run demo/);
    assert.deepEqual(namesOf(world), [LOCATE]);
  });
}

test('Given an empty SESSION line and a session with no id, when run-rebuild runs, then it is not refused', () => {
  const world = makeWorld({ answers: SECTION, ledger: [session('')], env: {} });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.doesNotMatch(io.stderr.joined(), /another session holds the run/);
  assert.deepEqual(appendsOf(world), []);
});

test('Given a run held by this session and a SESSION line of another phase, when run-rebuild runs, then it is not refused', () => {
  const world = makeWorld({ answers: SECTION, ledger: [session(CALLER), forgedSession(OTHER)] });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.doesNotMatch(io.stderr.joined(), /another session holds the run/);
});

const CONFIG = 'config-resolve.js';
const LINT = 'manifest-lint.sh';
const RESOLVE = 'pipeline-resolve.js';
const STATE = 'run-state.js';
const DRIVER = 'driver-state.sh';
const DEFAULT_MANIFEST = '.claude/workflow.md';
const NAMED_MANIFEST = '/home of/craft-fast.md';
const RESOLUTION = '{\n  "effective": []\n}\n';

const resolveLine = (flags) => `demo resolve RESOLVE: ${flags}`;
const REBUILD_PIECES = {
  ...SECTION,
  [RESOLVE]: answer(RESOLUTION),
  [STATE]: answer('{\n  "next": "design"\n}\n'),
  [DRIVER]: answer('', 1),
};

const rebuildWorld = ({ answers = {}, ledger = [resolveLine('none')], ...rest } = {}) =>
  makeWorld({ answers: { ...REBUILD_PIECES, ...answers }, ledger, ...rest });

const argsOf = (world, name) => callOf(world, name).args.slice(1);

const outputOf = (lines, flagsLine) => [
  ...lines,
  'craft-rebuild: not driven',
  flagsLine,
  'craft-rebuild: printed below: state, rebuild, resolution',
  '===== state =====',
  '{"next":"design"}',
  '===== rebuild =====',
  'SECTION',
  '===== resolution =====',
  '{"effective":[]}',
  '',
].join('\n');

test('Given an open run, when run-rebuild runs, then it prints the header and the three blocks in order', () => {
  const world = rebuildWorld();
  const io = makeIo();
  const sut = main;

  const result = sut([RUN], io, world.deps);

  assert.equal(result, 0);
  assert.equal(io.stdout.joined(), outputOf(
    ['craft-rebuild: demo nothing crossed', `demo ${LEDGER}`],
    'craft-rebuild: flags none, manifest none',
  ));
  assert.deepEqual(namesOf(world), [LOCATE, RESOLVE, STATE, DRIVER, SKILL]);
  assert.equal(callOf(world, STATE).input, RESOLUTION);
  assert.deepEqual(argsOf(world, STATE), [LEDGER, '--run', RUN]);
  assert.deepEqual(argsOf(world, DRIVER), ['active']);
});

test('Given --cross on a waiting boundary, when run-rebuild runs, then lines 1 and 2 are those of the crossing', () => {
  const world = rebuildWorld();
  const io = makeIo();
  const sut = main;

  const result = sut([RUN, '--cross', NEXT], io, world.deps);

  assert.equal(result, 0);
  assert.equal(io.stdout.joined(), outputOf(
    [`craft-rebuild: demo crossed ${NEXT}: ${OUTCOME}`, CROSSED_LINE],
    'craft-rebuild: flags none, manifest none',
  ));
  assert.equal(namesOf(world).includes(LOCATE), false);
});

const KEPT_OUTCOMES = [
  'not compacted: context 5000 below 120000',
  'not compacted: the person spoke first',
];
const PRINT_CALL_LINE = 'craft-rebuild: rebuild left out, print it in a call of its own: skill-text.sh run rebuild load';

// With no report nobody knows what the context holds, whatever newlines end the line.
for (const stdin of ['not compacted: no report from the mod\n', 'not compacted: no report from the mod\n\n']) {
  test(`Given the stdin ${JSON.stringify(stdin)}, when run-rebuild crosses, then it prints the three blocks`, () => {
    const world = rebuildWorld();
    const io = makeIo(stdin);
    const sut = main;

    const result = sut([RUN, '--cross', NEXT], io, world.deps);

    assert.equal(result, 0);
    assert.match(io.stdout.joined(), /\ncraft-rebuild: printed below: state, rebuild, resolution\n/);
  });
}

for (const outcome of KEPT_OUTCOMES) {
  test(`Given a crossing that is ${outcome}, when run-rebuild crosses, then it prints the state and names the print call`, () => {
    const world = rebuildWorld();
    const io = makeIo(`${outcome}\n`);
    const sut = main;

    const result = sut([RUN, '--cross', NEXT], io, world.deps);

    assert.equal(result, 0);
    assert.equal(io.stdout.joined(), [
      `craft-rebuild: demo crossed ${NEXT}: ${outcome}`,
      CROSSED_LINE,
      'craft-rebuild: not driven',
      'craft-rebuild: flags none, manifest none',
      PRINT_CALL_LINE,
      'craft-rebuild: printed below: state',
      '===== state =====',
      '{"next":"design"}',
      '',
    ].join('\n'));
    assert.equal(namesOf(world).includes(SKILL), false);
  });
}

test('Given two RESOLVE lines, when run-rebuild runs, then the last one gives the flags', () => {
  const world = rebuildWorld({ ledger: [resolveLine('--profile old'), resolveLine('--profile lean --skip design')] });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(argsOf(world, RESOLVE).slice(1), ['--profile', 'lean', '--skip', 'design']);
  assert.match(argsOf(world, RESOLVE)[0], /pipeline[/\\]default\.yml$/);
  assert.match(io.stdout.joined(), /\ncraft-rebuild: flags --profile lean --skip design, manifest none\n/);
});

test('Given a RESOLVE record under another phase, when run-rebuild runs, then the resolve record gives the flags', () => {
  const world = rebuildWorld({ ledger: [resolveLine('none'), 'demo review RESOLVE: --policy push=always'] });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(argsOf(world, RESOLVE).slice(1), []);
  assert.match(io.stdout.joined(), /\ncraft-rebuild: flags none, manifest none\n/);
});

const LEDGER_SEED = 20261225;
const SEEDED_LEDGERS = 300;
const MAX_SEEDED_LINES = 6;
const OTHER_PHASES = ['review', 'implementation', 'design', 'resolver', 'resolve-x', 'x-resolve'];
const OWN_RECORD = 'demo resolve RESOLVE: ';

// Each ledger mixes records of the resolve phase with look-alikes under other phases.
function seededLedgers(seed, count) {
  const random = mulberry32(seed);
  const below = (limit) => Math.floor(random() * limit);
  const lineAt = (ledger, line) => {
    const phase = random() < 0.4 ? 'resolve' : OTHER_PHASES[below(OTHER_PHASES.length)];
    const owner = phase === 'resolve' ? 'own' : 'forged';
    return `demo ${phase} RESOLVE: --profile ${owner}-${ledger}-${line}`;
  };
  return Array.from({ length: count }, (_, ledger) =>
    Array.from({ length: 1 + below(MAX_SEEDED_LINES) }, (__, line) => lineAt(ledger, line)));
}

function flagsUsedBy(ledger) {
  const world = rebuildWorld({ ledger });
  main([RUN], makeIo(), world.deps);
  return callOf(world, RESOLVE)?.args.slice(2) ?? null;
}

function flagsOfResolvePhase(ledger) {
  const own = ledger.findLast((line) => line.startsWith(OWN_RECORD));
  return own ? own.slice(OWN_RECORD.length).split(' ') : null;
}

test(`Given ${SEEDED_LEDGERS} ledgers of seed ${LEDGER_SEED}, when run-rebuild runs on each, then only a resolve record gives the flags`, () => {
  const sut = flagsUsedBy;
  const ledgers = seededLedgers(LEDGER_SEED, SEEDED_LEDGERS);

  const result = ledgers.map(sut);

  assert.deepEqual(result, ledgers.map(flagsOfResolvePhase));
});

test('Given a --config, when run-rebuild runs, then the named manifest is linted and resolved', () => {
  const world = rebuildWorld({
    ledger: [resolveLine('--config fast')],
    files: [DEFAULT_MANIFEST],
    answers: { [CONFIG]: answer(`${NAMED_MANIFEST}\n`, 0, 'config-resolve: a note\n') },
  });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(argsOf(world, CONFIG), ['fast']);
  assert.deepEqual(argsOf(world, LINT), [NAMED_MANIFEST]);
  assert.deepEqual(argsOf(world, RESOLVE).slice(1), [NAMED_MANIFEST]);
  assert.equal(io.stderr.joined(), 'config-resolve: a note\n');
});

test('Given no --config and a default manifest, when run-rebuild runs, then that manifest is used', () => {
  const world = rebuildWorld({ ledger: [resolveLine('--profile lean')], files: [DEFAULT_MANIFEST] });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(namesOf(world), [LOCATE, LINT, RESOLVE, STATE, DRIVER, SKILL]);
  assert.deepEqual(argsOf(world, RESOLVE).slice(1), [DEFAULT_MANIFEST, '--profile', 'lean']);
  assert.match(io.stdout.joined(), /, manifest \.claude\/workflow\.md\n/);
});

const DRIVER_ROWS = [
  ['driven', answer('/tmp/state\n'), 'driven', ''],
  ['not driven', answer('', 1, 'ignored\n'), 'not driven', ''],
  ['unusable', answer('', 2, 'driver-state: not a directory\n'), 'not driven', 'driver-state: not a directory\n'],
];

for (const [label, reply, line, relayed] of DRIVER_ROWS) {
  test(`Given a driver state that is ${label}, when run-rebuild runs, then the header says ${line}`, () => {
    const world = rebuildWorld({ answers: { [DRIVER]: reply } });
    const io = makeIo();
    const sut = main;

    sut([RUN], io, world.deps);

    assert.equal(io.stdout.joined().split('\n')[2], `craft-rebuild: ${line}`);
    assert.equal(io.stderr.joined(), relayed);
  });
}

test('Given a Resolution too large for the bound, when run-rebuild runs, then it is saved and named', () => {
  const large = JSON.stringify({ effective: [], filler: 'x'.repeat(30_000) });
  const world = rebuildWorld({ answers: { [RESOLVE]: answer(large) } });
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(world.saved, [{ name: 'resolution', text: large }]);
  assert.match(io.stdout.joined(), /craft-rebuild: resolution saved, read it whole: \S+resolution\.txt/);
  assert.match(io.stdout.joined(), /craft-rebuild: printed below: state, rebuild\n/);
});

const BLOCKED_EXIT = 4;
const BLOCKED_LINE = 'craft-rebuild: blocked, do steps 1 to 3 by hand: the reason is on stderr';
const fail = (stderr, code = 1) => answer('', code, stderr);
const blockedOutput = (known) => [...known, BLOCKED_LINE, SECTION_BLOCK].join('\n');
const titles = ['craft-rebuild: demo nothing crossed', `demo ${LEDGER}`];
const FLAGS_NONE = 'craft-rebuild: flags none, manifest none';

const BLOCKS = [
  ['no RESOLVE line', { ledger: [] }, /^craft-rebuild: no RESOLVE: line on the ledger\n$/, titles],
  ['a RESOLVE line that is not modelled', { ledger: [resolveLine('--verbose x')] },
    /^craft-rebuild: the RESOLVE: line is not modelled: --verbose x\n$/, titles],
  ['a config that is not found', { ledger: [resolveLine('--config gone')], answers: { [CONFIG]: fail('no manifest\n') } },
    /^no manifest\ncraft-rebuild: config-resolve\.js failed \(exit 1\)\n$/, titles],
  ['a manifest that does not lint', { files: [DEFAULT_MANIFEST], answers: { [LINT]: fail('invalid\n') } },
    /^invalid\ncraft-rebuild: manifest-lint\.sh failed \(exit 1\)\n$/,
    [...titles, 'craft-rebuild: flags none, manifest .claude/workflow.md']],
  ['a resolution that fails', { answers: { [RESOLVE]: fail('bad\n', 2) } },
    /^bad\ncraft-rebuild: pipeline-resolve\.js failed \(exit 2\)\n$/, [...titles, FLAGS_NONE]],
  ['an AWAITING mismatch', { answers: { [STATE]: fail('run-state: AWAITING(propose) mismatch\n') } },
    /^run-state: AWAITING\(propose\) mismatch\ncraft-rebuild: run-state\.js failed \(exit 1\)\n$/,
    [...titles, FLAGS_NONE]],
  ['a locate that fails', { answers: { [LOCATE]: fail('broken\n') } },
    /^broken\ncraft-rebuild: run-ledger\.sh locate failed \(exit 1\)\n$/, [titles[0]]],
];

for (const [label, setup, reason, known] of BLOCKS) {
  test(`Given ${label}, when run-rebuild runs, then it exits 4 with the reason and the section`, () => {
    const world = rebuildWorld(setup);
    const io = makeIo();
    const sut = main;

    const result = sut([RUN], io, world.deps);

    assert.equal(result, BLOCKED_EXIT);
    assert.match(io.stderr.joined(), reason);
    assert.equal(io.stdout.joined(), blockedOutput(known));
  });
}

test('Given a crossing and a rebuild that is blocked, when run-rebuild crosses, then the header names the crossing', () => {
  const world = rebuildWorld({ ledger: [] });
  const io = makeIo();
  const sut = main;

  const result = sut([RUN, '--cross', NEXT], io, world.deps);

  assert.equal(result, BLOCKED_EXIT);
  assert.equal(io.stdout.joined(), blockedOutput([`craft-rebuild: demo crossed ${NEXT}: ${OUTCOME}`, CROSSED_LINE]));
});

test('Given a crossing that kept the context and a blocked rebuild, when run-rebuild crosses, then it names the print call with no block', () => {
  const world = rebuildWorld({ ledger: [] });
  const outcome = 'not compacted: the person spoke first';
  const io = makeIo(`${outcome}\n`);
  const sut = main;

  const result = sut([RUN, '--cross', NEXT], io, world.deps);

  assert.equal(result, BLOCKED_EXIT);
  assert.equal(io.stdout.joined(), [
    `craft-rebuild: demo crossed ${NEXT}: ${outcome}`,
    CROSSED_LINE,
    'craft-rebuild: blocked, the reason is on stderr. When you do not hold the rebuild section, '
      + 'print it with the call below, then follow its exit table',
    PRINT_CALL_LINE,
    'craft-rebuild: printed below: nothing',
    '',
  ].join('\n'));
  assert.equal(namesOf(world).includes(SKILL), false);
});

test('Given a SESSION line that cannot be appended, when run-rebuild crosses, then it exits 4 naming the crossing', () => {
  const world = rebuildWorld({ ledger: [session(OTHER)], answers: { [APPEND]: fail('cannot append\n') } });
  const io = makeIo();
  const sut = main;

  const result = sut([RUN, '--cross', NEXT], io, world.deps);

  assert.equal(result, BLOCKED_EXIT);
  assert.match(io.stderr.joined(), /run-ledger\.sh append failed \(exit 1\)\n$/);
  assert.equal(io.stdout.joined(), blockedOutput([`craft-rebuild: demo crossed ${NEXT}: ${OUTCOME}`, CROSSED_LINE]));
});

test('Given a section that cannot be read, when run-rebuild runs, then it exits 4 with the header alone', () => {
  const world = rebuildWorld({ answers: { [SKILL]: fail('skill-text: no file\n') } });
  const io = makeIo();
  const sut = main;

  const result = sut([RUN], io, world.deps);

  assert.equal(result, BLOCKED_EXIT);
  assert.equal(
    io.stderr.joined(),
    'skill-text: no file\ncraft-rebuild: skill-text.sh failed (exit 1)\nskill-text: no file\n',
  );
  assert.equal(io.stdout.joined(), [
    ...titles, 'craft-rebuild: not driven', FLAGS_NONE, BLOCKED_LINE, 'craft-rebuild: printed below: nothing', '',
  ].join('\n'));
});

test('Given no --cross, when run-rebuild runs, then stdin is not read', () => {
  const world = makeWorld();
  const io = makeIo();
  const sut = main;

  sut([RUN], io, world.deps);

  assert.deepEqual(io.reads, []);
  assert.equal(namesOf(world).includes(CROSS), false);
});

test('Given an outcome that only quotes "not compacted", when run-rebuild crosses, then it prints the three blocks', () => {
  const world = rebuildWorld();
  const io = makeIo('compacted after an earlier not compacted: busy\n');
  const sut = main;

  sut([RUN, '--cross', NEXT], io, world.deps);

  assert.match(io.stdout.joined(), /\ncraft-rebuild: printed below: state, rebuild, resolution\n/);
});

test('Given only a run double, when run-rebuild runs, then it reads the disk, the environment and a scratch folder', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'craft-rebuild-deps-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const ledger = join(folder, 'demo.md');
  const holder = `demo resolve SESSION: ${process.env.CLAUDE_CODE_SESSION_ID ?? ''}`;
  writeFileSync(ledger, `${holder}\n${resolveLine('none')}\n`);
  const large = JSON.stringify({ effective: [], filler: 'x'.repeat(30_000) });
  const world = rebuildWorld({ answers: { [LOCATE]: answer(`${RUN} ${ledger}\n`), [RESOLVE]: answer(large) } });
  const io = makeIo();
  const sut = main;

  const result = sut([RUN], io, { run: world.deps.run });

  assert.equal(result, 0, io.stderr.joined());
  const [, saved] = io.stdout.joined().match(/resolution saved, read it whole: (\S.*) \(\d+ characters\)/);
  t.after(() => removeScratchOf(saved, 'craft-rebuild.'));
  assert.equal(saved.startsWith(join(tmpdir(), 'craft-rebuild.')), true, saved);
  assert.equal(readFileSync(saved, 'utf8'), large);
});
