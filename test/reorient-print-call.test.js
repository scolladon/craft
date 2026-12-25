'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mulberry32 } = require('../engine/test-helpers/git-differential-harness.js');

const HOOKS_DIR = path.join(__dirname, '..', 'hooks');
const HOOK = 'reorient-after-compact.sh';
const HOOK_FILES = [HOOK, 'bound-run.sh'];
const RUN_ID = 'r1';
const SEED = 20261225;
const SEEDED_ROOTS = 16;
const MAX_FRAGMENTS = 4;
const SPAWN_TIMEOUT_MS = 30_000;
const EXECUTABLE = 0o755;
const PRINT_INTRO = /^Rebuild: print the rebuild text/;
const RUN_STATE_INTRO = '3. Pipe that Resolution into: ';
const NOT_FOUND = -1;

// One row per class of character that stays active inside double quotes, plus the space
// that splits an unquoted word.
const CLASS_ROOTS = ['a"b', 'a$HOME', 'a`echo X`', 'a$(echo X)', 'a b'];
// Letters outside ASCII: in a UTF-8 locale an old bash escapes one byte of such a letter and
// leaves the next one raw, so the reader of the block gets a path that no longer exists.
const NON_ASCII_ROOTS = ['École', 'À', '日本', 'Łódź'];
// The hook runs in the locale of the session, a UTF-8 one as a rule, and its output is read as UTF-8.
const HOOK_LOCALE = 'en_US.UTF-8';
// Every fragment is legal in a folder name. A substitution runs the builtin echo only.
const FRAGMENTS = ['a', ' ', '\t', '"', "'", '$HOME', '$(echo X)', '`echo X`', '\\', '&', ';', '|', '*', '?', '[', '!',
  '#', '%s', '~', '=', '<', '>', '(', ')', '{', '}', 'É', '日'];
// The draw of a seed may miss a fragment, and a tab in a root changes the form of the whole
// word: one root per fragment reaches each of them alone.
const FRAGMENT_ROOTS = FRAGMENTS.map((fragment) => `a${fragment}b`);

const LEDGER_STUB = '#!/bin/bash\nprintf \'r1 %s\\n\' "$(cat "${0%/*}/ledger.path")"\n';
const SKILL_TEXT_STUB = '#!/bin/bash\nprintf \'MARKER %s\\n\' "$*"\n';
const NODE_STUB = '#!/bin/bash\nprintf \'%s\\n\' "$@"\n';

function seededRoots(seed, count) {
  const random = mulberry32(seed);
  const pick = () => FRAGMENTS[Math.floor(random() * FRAGMENTS.length)];
  const roots = new Set();
  while (roots.size < count) {
    const fragments = 1 + Math.floor(random() * MAX_FRAGMENTS);
    roots.add(`r${Array.from({ length: fragments }, pick).join('')}`);
  }
  return [...roots];
}

function writeExecutable(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: EXECUTABLE });
}

function plantRoot(base, name) {
  const root = path.join(base, 'roots', name);
  const ledger = path.join(root, 'ledger.md');
  for (const file of HOOK_FILES) {
    fs.mkdirSync(path.join(root, 'hooks'), { recursive: true });
    fs.copyFileSync(path.join(HOOKS_DIR, file), path.join(root, 'hooks', file));
  }
  writeExecutable(path.join(root, 'scripts', 'run-ledger.sh'), LEDGER_STUB);
  writeExecutable(path.join(root, 'scripts', 'skill-text.sh'), SKILL_TEXT_STUB);
  fs.writeFileSync(path.join(root, 'scripts', 'ledger.path'), ledger);
  fs.writeFileSync(ledger, `${RUN_ID} resolve RESOLVE: none\n`);
  return { root, ledger };
}

function emittedCalls(root, base) {
  const run = spawnSync('/bin/bash', [path.join(root, 'hooks', HOOK)], {
    input: JSON.stringify({ transcript_path: path.join(base, 'transcript.jsonl'), cwd: base }),
    encoding: 'utf8',
    env: { PATH: process.env.PATH, LC_ALL: HOOK_LOCALE },
    timeout: SPAWN_TIMEOUT_MS,
  });
  const lines = run.stdout.split('\n');
  const intro = lines.findIndex((line) => PRINT_INTRO.test(line));
  const runState = lines.find((line) => line.startsWith(RUN_STATE_INTRO));
  if (intro === NOT_FOUND || runState === undefined) return null;
  return { printCall: lines[intro + 1], runState: runState.slice(RUN_STATE_INTRO.length) };
}

// The pasted line runs with no startup file, a PATH that holds one stub and a home inside the
// throwaway folder, so a line that the shell reads wrongly can reach nothing else.
function paste(line, base) {
  const run = spawnSync('/bin/bash', ['--noprofile', '--norc', '-c', line], {
    cwd: base,
    encoding: 'utf8',
    env: { PATH: path.join(base, 'stubs'), HOME: path.join(base, 'home') },
    timeout: SPAWN_TIMEOUT_MS,
  });
  return { status: run.status, stdout: run.stdout };
}

function problemsOf(base, name) {
  const { root, ledger } = plantRoot(base, name);
  const calls = emittedCalls(root, base);
  if (calls === null) return [`no call emitted for root ${JSON.stringify(name)}`];
  const expected = [
    [calls.printCall, 'MARKER run rebuild load\n'],
    [calls.runState, `${path.join(root, 'engine', 'bin', 'run-state.js')}\n${ledger}\n--run\n${RUN_ID}\n`],
  ];
  return expected.flatMap(([line, stdout]) => {
    const result = paste(line, base);
    const holds = result.status === 0 && result.stdout === stdout;
    return holds ? [] : [`root ${JSON.stringify(name)}: ${JSON.stringify(line)} gave exit ${result.status} and ${JSON.stringify(result.stdout)}`];
  });
}

function withThrowaway(act) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'craft-reorient-')));
  try {
    writeExecutable(path.join(base, 'stubs', 'node'), NODE_STUB);
    fs.mkdirSync(path.join(base, 'home'));
    return act(base);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

for (const name of [...CLASS_ROOTS, ...NON_ASCII_ROOTS]) {
  test(`Given a plugin root named ${JSON.stringify(name)}, when the calls of the reorient block are pasted into a shell, then each one runs the file of that root with its arguments whole`, () => {
    withThrowaway((base) => {
      const sut = problemsOf;

      const result = sut(base, name);

      assert.deepStrictEqual(result, []);
    });
  });
}

test(`Given ${SEEDED_ROOTS} plugin roots of seed ${SEED}, when the calls of the reorient block are pasted into a shell, then each one runs the file of its root with its arguments whole`, () => {
  withThrowaway((base) => {
    const sut = problemsOf;

    const result = seededRoots(SEED, SEEDED_ROOTS).flatMap((name) => sut(base, name));

    assert.deepStrictEqual(result, []);
  });
});

test('Given one plugin root per fragment, when the calls of the reorient block are pasted into a shell, then each one runs the file of its root with its arguments whole', () => {
  withThrowaway((base) => {
    const sut = problemsOf;

    const result = FRAGMENT_ROOTS.flatMap((name) => sut(base, name));

    assert.deepStrictEqual(result, []);
  });
});
