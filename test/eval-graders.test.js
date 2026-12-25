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
];

test('Given the call forms a session writes, when the entry grader reads them, then each one matches', () => {
  const sut = patternOf('entered');

  const result = ENTRIES.filter((command) => !sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(ENTRIES.length, 20);
});

test('Given commands that do not enter a phase, when the entry grader reads them, then none matches', () => {
  const sut = patternOf('entered');

  const result = NOT_ENTRIES.filter((command) => sut.test(inputOf(command)));

  assert.deepStrictEqual(result, []);
  assert.strictEqual(NOT_ENTRIES.length, 14);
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
