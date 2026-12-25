'use strict';
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { mulberry32 } = require('../engine/test-helpers/git-differential-harness.js');
const { assertIncludesAll, sliceProse } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const SKILL_STEP_START = /^2\. \*\*Resolve the skill\*\*/;
const EXECUTION_STEP_START = /^3\. \*\*Resolve execution\*\*/;

const readSkillStep = () => sliceProse(readRunSkill('core'), SKILL_STEP_START, EXECUTION_STEP_START);

test('Given walk step 2, when a craft-native procedure is opened, then it is printed and never loaded through the Skill tool', () => {
  const sut = readSkillStep();

  assertIncludesAll(sut, [
    '- `craft:<id>`: the entry call of step 4 prints the skill (`--skill <id>`)',
    'Follow the whole text',
    'Never load it through the Skill tool',
    'where the entry call exits 1 and names the file',
  ]);
});

test('Given walk step 2, when a procedure has another namespace, then the Skill tool opens it', () => {
  const sut = readSkillStep();

  assertIncludesAll(sut, ['Any other namespace: invoke it with the Skill tool']);
});

const SKILL_TEXT_SOURCE = path.resolve(__dirname, '..', 'scripts', 'skill-text.sh');
const SCRIPT_NAME_PATTERN = /^readonly NAME_PATTERN='(.+)'$/m;
const STEP_ID_RULE = /An id that does not match `(.+?)` never reaches a Bash call: it is the STOP below/;
const SHELL_INERT = /^[A-Za-z0-9_-]+$/;
const ID_SEED = 20261225;
const SEEDED_IDS = 400;
const MAX_ID_FRAGMENTS = 4;
// Every character a shell acts on when the id is written bare into a Bash call, among inert words.
const ID_FRAGMENTS = ['design', 'a', 'x1', '-', ';', ' ', '\n', '\t', '|', '&', '<', '>', '(', ')', '$', '`', '\\', '"', "'",
  '*', '?', '[', ']', '{', '}', '!', '#', '~', '=', '%', '$(echo X)', '`echo X`', '../'];

const statedIdPattern = () => new RegExp(readSkillStep().match(STEP_ID_RULE)[1]);

function seededIds(seed, count) {
  const random = mulberry32(seed);
  const pick = () => ID_FRAGMENTS[Math.floor(random() * ID_FRAGMENTS.length)];
  return Array.from({ length: count }, () =>
    Array.from({ length: 1 + Math.floor(random() * MAX_ID_FRAGMENTS) }, pick).join(''));
}

test('Given walk step 2, when its id rule is read, then it states the pattern the script enforces', () => {
  const sut = readSkillStep();

  const [, stated] = sut.match(STEP_ID_RULE);

  const [, enforced] = fs.readFileSync(SKILL_TEXT_SOURCE, 'utf8').match(SCRIPT_NAME_PATTERN);
  assert.strictEqual(stated, enforced);
});

test('Given an id that holds a command separator, when the id rule of walk step 2 judges it, then it is refused', () => {
  const sut = statedIdPattern();

  const result = sut.test('design;id');

  assert.strictEqual(result, false);
});

test(`Given ${SEEDED_IDS} ids of seed ${ID_SEED}, when the id rule of walk step 2 judges each, then every id it lets through is inert in a shell`, () => {
  const sut = statedIdPattern();
  const ids = seededIds(ID_SEED, SEEDED_IDS);

  const result = ids.filter((id) => sut.test(id));

  assert.deepStrictEqual(result.filter((id) => !SHELL_INERT.test(id)), []);
  assert.ok(result.length > 0, 'expected the seed to draw at least one id the rule lets through');
});

// The harness cuts an attached skill at 60,000 characters, after it fills in the root and the
// arguments: the bound leaves room for both.
const CORE_CHARACTER_BOUND = 45_000;

test('Given the core of the run skill, when its characters are counted, then they stay under the bound', () => {
  const sut = readRunSkill('core');

  const result = sut.length;

  assert.ok(result <= CORE_CHARACTER_BOUND, `core holds ${result} characters`);
});

const STUB_START = /^## 0 — Resolve/;
const LEDGER_START = /^## Run ledger/;
const STUB_STEPS = /`resolve` holds steps (.+?)\. `load` holds steps (.+?)\. Take them in this order: (.+?)\./;
const JOIN_ID = 'Join';
const START_ORDER = ['0-driver', '0a', '0b', '1', '1b', '1c', '1c-mem', '1c-int', '1d', '1e', '2', '3', '4'];

const stepIds = (sentence) => sentence.replaceAll('**', '').split(/, | and /);
const stepOpening = (id) => new RegExp(id === JOIN_ID ? '^\\*\\*Join\\.\\*\\*' : `^${id}\\. `, 'm');

test('Given the start stub, when its steps are listed, then each one opens a line in the file it names', () => {
  const sut = sliceProse(readRunSkill('core'), STUB_START, LEDGER_START);

  const [, resolveList, loadList, orderList] = sut.match(STUB_STEPS);
  const held = [['resolve', stepIds(resolveList)], ['load', stepIds(loadList)]];

  for (const [section, ids] of held) {
    const text = readRunSkill(section);
    for (const id of ids) assert.match(text, stepOpening(id), `step ${id} opens no line of ${section}`);
  }
  assert.deepStrictEqual(
    stepIds(orderList).sort(),
    held.flatMap(([, ids]) => ids).filter((id) => id !== JOIN_ID).sort(),
  );
});

test('Given the start stub, when its order is read, then the steps of both files interleave as a run takes them', () => {
  const sut = sliceProse(readRunSkill('core'), STUB_START, LEDGER_START);

  const [, , , orderList] = sut.match(STUB_STEPS);

  assert.deepStrictEqual(stepIds(orderList), START_ORDER);
});

test('Given the start stub, when read, then it says when to print, how to print and what a failed print means', () => {
  const sut = sliceProse(readRunSkill('core'), STUB_START, LEDGER_START);

  assertIncludesAll(sut, [
    'A run starts here, `--join` included, before anything else',
    'in a Bash call of its own, and follow the whole output',
    'A non-zero exit is a STOP: surface its stderr.',
  ]);
});

const TOKENS_START = /^### Run-record tokens/;

test('Given the Run ledger section, when read, then it holds the rules of the whole run', () => {
  const sut = sliceProse(readRunSkill('core'), LEDGER_START, TOKENS_START);

  assertIncludesAll(sut, [
    "appended in the tool call that produces it or in the orchestrator's very next tool call",
    '**One ledger, one place, the whole run.**',
    '**Only the orchestrator ever appends to this file**',
  ]);
});

test('Given the Run ledger section, when its flush rule is read, then only one append has a call of its own', () => {
  const sut = sliceProse(readRunSkill('core'), LEDGER_START, TOKENS_START);

  assertIncludesAll(sut, [
    'A line rides in a call the work needs anyway',
    'Only a `BOUNDARY(` append has a call of its own',
  ]);
});

const FLAG_STEP_START = /^0a\. /;
const JOIN_BLOCK_START = /^\*\*Join\.\*\*/;

test('Given the resolve steps, when the block after flag parsing is read, then the first resolve takes one Bash call', () => {
  const sut = sliceProse(readRunSkill('resolve'), FLAG_STEP_START, JOIN_BLOCK_START);

  assertIncludesAll(sut, [
    '**One call.**',
    'Run 0-driver, 0b, 1 and 1b in one Bash call, and print the exit code of each.',
    'exit 1 of the driver probe is not a failure',
  ]);
});

const CROSSING_STUB_START = /^## Boundary crossing/;
const REBUILD_STUB_START = /^## Rebuild after compaction/;
const DONE_START = /^## Done/;

test('Given the crossing stub, when read, then one call crosses and rebuilds, and its printed section is followed', () => {
  const sut = sliceProse(readRunSkill('core'), CROSSING_STUB_START, REBUILD_STUB_START);

  assertIncludesAll(sut, [
    'which crosses and rebuilds',
    'Follow the `rebuild` section it prints.',
    'engine/bin/run-rebuild.js" <run-id> --cross <next>',
    "On a person's message, print the section when it is not in the context, before the crossing call it gives",
  ]);
});

test('Given the crossing stub, when the outcome is not compacted, then the run walks on without a new print', () => {
  const sut = sliceProse(readRunSkill('core'), CROSSING_STUB_START, REBUILD_STUB_START);

  assertIncludesAll(sut.replace(/\s+/g, ' '), [
    'On a `not compacted` outcome it prints none: walk on from `<next>`, after you answer the person who spoke.',
    'Print the section only when it is not in the context.',
  ]);
});

test('Given the rebuild stub,when read, then it forbids a reload of the run skill and makes the rebuild call first', () => {
  const sut = sliceProse(readRunSkill('core'), REBUILD_STUB_START, DONE_START);

  assertIncludesAll(sut, [
    'do not load this skill again: the harness attaches it whole',
    "the message is not the plugin's continue prompt",
    'make this call before any other act, then follow the section it prints',
    'engine/bin/run-rebuild.js" <run-id>',
  ]);
});

const ROOT = path.resolve(__dirname, '..');
const SKILL_TEXT = path.join(ROOT, 'scripts', 'skill-text.sh');
const RUN_SKILL_DIR = path.join(ROOT, 'skills', 'run');
const PRINT_CALL = /skill-text\.sh" run ([a-z -]+)$/gm;
const PRINTED_LIMIT = 28_000;
const UNFILLED_ROOT = '${CLAUDE_PLUGIN_ROOT}';
const REBUILD_MAIN = path.join(ROOT, 'engine', 'src', 'run-rebuild-main.js');
const REBUILD_TEXT_LINE = /^const REBUILD_TEXT = \['run', ((?:'[a-z-]+'(?:, )?)+)\];$/m;

const printSections = (sections) => execFileSync('bash', [SKILL_TEXT, 'run', ...sections.split(' ')], { encoding: 'utf8' });

const sectionFiles = () =>
  fs.readdirSync(RUN_SKILL_DIR).filter((file) => file.endsWith('.md') && file !== 'SKILL.md').sort();

function rebuildBinSections() {
  const line = fs.readFileSync(REBUILD_MAIN, 'utf8').match(REBUILD_TEXT_LINE);
  assert.ok(line, `no REBUILD_TEXT line in ${REBUILD_MAIN}`);
  return line[1].replaceAll("'", '').split(', ').join(' ');
}

test('Given the print calls of the core and of the rebuild bin, when run, then each moment is under 28,000 characters with no unfilled root, and every section file is printed by at least one call', () => {
  const sut = [...readRunSkill('core').matchAll(PRINT_CALL)].map((match) => match[1]);
  const moments = [...sut, rebuildBinSections()];

  const result = moments.map(printSections);

  assert.deepStrictEqual(sut, ['resolve load', 'rebuild', 'done']);
  for (const printed of result) {
    assert.ok(printed.length < PRINTED_LIMIT, `printed ${printed.length} characters`);
    assert.ok(!printed.includes(UNFILLED_ROOT), 'expected the root filled in');
  }
  const named = new Set(moments.flatMap((sections) => sections.split(' ').map((section) => `${section}.md`)));
  assert.deepStrictEqual([...named].sort(), sectionFiles());
});
