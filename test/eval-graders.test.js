'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const GRADERS = path.join(__dirname, '..', 'evals', 'run-enters-phase-once', 'graders');
const PATTERN_LINE = /^input_match: '((?:[^']|'')*)'$/m;

// A single-quoted YAML scalar has one escape: a doubled quote stands for one.
function patternOf(grader) {
  const text = fs.readFileSync(path.join(GRADERS, `${grader}.md`), 'utf8');
  const line = text.match(PATTERN_LINE);
  assert.ok(line, `no single-quoted input_match in ${grader}`);
  return new RegExp(line[1].replaceAll("''", "'"));
}

// A grader reads the JSON text of a tool input, not the command itself.
const inputOf = (command) => JSON.stringify({ command, description: 'Enter the phase' });

const BIN = '/p/engine/bin/phase-enter.js';
const DEFAULTED = '${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/phase-enter.js';
const ENTRIES = [
  `node "${BIN}" demo requirements --skill requirements`,
  `node '${BIN}' greet workspace`,
  `node ${BIN} greet workspace`,
  `node "${DEFAULTED}" demo design`,
  `node "\${CRAFT_ROOT:-/a b/craft}/engine/bin/phase-enter.js" demo design`,
  `node "${BIN}" "greet-shout" requirements`,
  `node "${BIN}" 'greet-shout' 'requirements'`,
  `node "${BIN}" "$run" requirements`,
  `node ${BIN} $RUN_ID requirements`,
  `node "${BIN}" \${run} requirements`,
  `node "${BIN}" \\\n  demo \\\n  requirements`,
  `node \\\n  "${BIN}" demo requirements`,
  `node "${BIN}"\tdemo\trequirements`,
  `cat <<'EOF' > /tmp/x\ntext\nEOF\nnode "${BIN}" demo requirements`,
  `cat <<'EOF' > /tmp/x\ntext\nEOF\n  node "${BIN}" demo requirements`,
  `cd /repo && node "${BIN}" demo requirements`,
  `cat <<'EOF' >> /tmp/x && node "${BIN}" demo requirements\ntext\nEOF`,
  `run=demo; node "${BIN}" "$run" requirements`,
  `CRAFT_ROOT=/p node "${BIN}" demo requirements`,
  `out=$(node "${BIN}" demo requirements)`,
  `/usr/bin/node "${BIN}" demo requirements`,
  `"/usr/bin/node" "${BIN}" demo requirements`,
  `'/usr/bin/node' "${BIN}" demo requirements`,
  `$(which node) "${BIN}" demo requirements`,
  `nice -n 19 node "${BIN}" demo requirements`,
  `time node "${BIN}" demo requirements`,
  `env X=1 node "${BIN}" demo requirements`,
  `if true; then node "${BIN}" demo requirements; fi`,
  `{ node "${BIN}" demo requirements; }`,
  `CRAFT_ROOT="/p" node "${BIN}" demo requirements`,
  `true &&\tnode "${BIN}" demo requirements`,
  `cd /repo; node "${BIN}" demo requirements`,
  `true | node "${BIN}" demo requirements`,
  `node\t"${BIN}" demo requirements`,
  `node --no-warnings "${BIN}" demo requirements`,
  `node\t--no-warnings\t"${BIN}" demo requirements`,
  `node --no-warnings \\\n  "${BIN}" demo requirements`,
  `node "\${CLAUDE_PLUGIN_ROOT}"/engine/bin/phase-enter.js demo requirements`,
  `node '/a b'/engine/bin/phase-enter.js demo requirements`,
  `node /a\\ b/engine/bin/phase-enter.js demo requirements`,
  `node "${BIN}" 2fa requirements`,
  `node "${BIN}" demo "$phase"`,
];

const NOT_ENTRIES = [
  `cat ${BIN}`,
  `cat ${BIN}\nls foo`,
  `cat "${BIN}" demo requirements`,
  `sed -n 1,20p ${BIN}\ngit status`,
  `grep -n main ${BIN} src\nls foo`,
  `grep -n node ${BIN} src`,
  `ls ${BIN} docs\nwc -l x`,
  `wc -l ${BIN} README.md`,
  `node ${BIN} --help`,
  `node "${BIN}" --help\nls foo`,
  `node --version\ncat ${BIN} src`,
  `node ${BIN}\nls foo`,
  `node "${BIN}" demo\nls`,
  `node "${BIN}" demo 2>&1`,
  `ls x_node ${BIN} docs lib`,
  `ls .node ${BIN} docs lib`,
  `ls my-node ${BIN} docs lib`,
  `grep -n node src ${BIN} docs lib`,
  `node --version\ncat ${BIN} docs lib`,
  `node --version && cat ${BIN} docs lib`,
  `node x;engine/bin/phase-enter.js demo requirements`,
  `node x|engine/bin/phase-enter.js demo requirements`,
  `node x&engine/bin/phase-enter.js demo requirements`,
];

// Text that is not a call and matches. Other graders of the case cover a session that never ran it.
const LENIENT_MATCHES = [
  `echo 'node ${BIN} demo requirements'`,
  `cat <<'EOF' > /tmp/x\nnode "${BIN}" demo requirements\nEOF`,
  `grep -n node ${BIN} src lib`,
];

// Real calls the grader does not see.
const KNOWN_MISSES = [
  `node "$bin" demo requirements`,
  `node $(git rev-parse --show-toplevel)/engine/bin/phase-enter.js demo requirements`,
  `node --require /p/x.js "${BIN}" demo requirements`,
];

test('Given the call forms a session writes, when the entry grader reads them, then each one matches', () => {
  const sut = patternOf('entered');

  const result = ENTRIES.filter((command) => !sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(ENTRIES.length, 42);
});

test('Given commands that do not enter a phase, when the entry grader reads them, then none matches', () => {
  const sut = patternOf('entered');

  const result = NOT_ENTRIES.filter((command) => sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(NOT_ENTRIES.length, 23);
});

test('Given text that holds the call without running it, when the entry grader reads it, then each one matches', () => {
  const sut = patternOf('entered');

  const result = LENIENT_MATCHES.filter((command) => !sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(LENIENT_MATCHES.length, 3);
});

test('Given real calls the entry grader is known to miss, when it reads them, then none matches', () => {
  const sut = patternOf('entered');

  const result = KNOWN_MISSES.filter((command) => sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(KNOWN_MISSES.length, 3);
});

const SEPARATE_CALLS = [
  ['no-separate-contract', 'node /p/engine/bin/contract-assemble.js --descriptor-id design'],
  ['no-separate-hints', 'node "/p/engine/bin/lessons-hint.js" --phase design'],
  ['no-separate-hints', 'node "/p/engine/bin/rulings-hint.js" --register r.md'],
  ['no-separate-phase-start', '"$ledger" append demo design <<\'EOF\'\nPHASE-START(design):\nEOF'],
];

for (const [grader, command] of SEPARATE_CALLS) {
  test(`Given the grader ${grader}, when it reads ${JSON.stringify(command)}, then it matches`, () => {
    const sut = patternOf(grader);

    const result = sut.test(inputOf(command));

    assert.strictEqual(result, true);
  });
}

for (const grader of ['no-separate-contract', 'no-separate-hints', 'no-separate-phase-start']) {
  test(`Given the grader ${grader}, when it reads the entry calls, then none matches`, () => {
    const sut = patternOf(grader);

    const result = ENTRIES.filter((command) => sut.test(inputOf(command)));

    assert.deepStrictEqual(result, []);
  });
}
