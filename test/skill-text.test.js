'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pinnedGitEnv } = require('./helpers/tmp-git-repo');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'skill-text.sh');
const DEMO_SKILL = '---\nname: demo\n---\n# Demo\n\nbefore\n---\nafter\n';
const DEMO_BODY = '# Demo\n\nbefore\n---\nafter\n';
const PIPELINE = path.join(ROOT, 'pipeline', 'default.yml');
const PROCEDURE_LINE = /^\s*procedure: craft:(\S+)/gm;
const PLUGIN_ROOT_VARIABLE = '${CLAUDE_PLUGIN_ROOT}';
const PHASE_SKILL_MAX_CHARS = 28000;
const USAGE_EXIT = 2;
const MISSING_EXIT = 1;
const USAGE_CASES = [
  ['no argument', []],
  ['a skill name that climbs out of the folder', ['../x']],
  ['an upper-case skill name', ['SKILL']],
  ['a section name that climbs out of the folder', ['run', '../x']],
  ['a skill name that climbs after a valid start', ['run/../x']],
];

function makeTree(files, rootName = 'tree') {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'craft-skill-text-')));
  const root = path.join(base, rootName);
  const script = path.join(root, 'scripts', 'skill-text.sh');
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.copyFileSync(SCRIPT, script);
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return { base, root, script };
}

const run = (script, args, env = {}) =>
  spawnSync('bash', [script, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });

test('Given a skill with frontmatter and no section, when skill-text runs, then it prints the body without the frontmatter', () => {
  const tree = makeTree({ 'skills/demo/SKILL.md': DEMO_SKILL });
  try {
    const sut = tree.script;

    const result = run(sut, ['demo']);

    assert.strictEqual(result.status, 0, result.stderr);
    assert.strictEqual(result.stdout, DEMO_BODY);
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

test('Given two sections, when skill-text runs, then it prints both in the order asked', () => {
  const tree = makeTree({ 'skills/demo/one.md': 'first\n', 'skills/demo/two.md': 'second\n' });
  try {
    const sut = tree.script;

    const result = run(sut, ['demo', 'two', 'one']);

    assert.strictEqual(result.status, 0, result.stderr);
    assert.strictEqual(result.stdout, 'second\nfirst\n');
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

test('Given the plugin-root variable twice inside a CRAFT_ROOT default, when skill-text runs, then both are replaced and the default syntax stays', () => {
  const call = '"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/x"';
  const tree = makeTree({ 'skills/demo/SKILL.md': `${call} ${call}\n` });
  try {
    const sut = tree.script;

    const result = run(sut, ['demo']);

    const expected = `"\${CRAFT_ROOT:-${tree.root}}/x"`;
    assert.strictEqual(result.stdout, `${expected} ${expected}\n`);
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

test('Given a root folder with a space, an ampersand and a backslash, when skill-text runs, then the root appears unchanged', () => {
  const tree = makeTree({ 'skills/demo/SKILL.md': `${PLUGIN_ROOT_VARIABLE}/x\n` }, 'a b&c\\d');
  try {
    const sut = tree.script;

    const result = run(sut, ['demo']);

    assert.strictEqual(result.stdout, `${tree.root}/x\n`);
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

test('Given CLAUDE_PLUGIN_ROOT and CRAFT_ROOT pointing elsewhere, when skill-text runs, then the output is the same as with neither set', () => {
  const tree = makeTree({ 'skills/demo/SKILL.md': `${PLUGIN_ROOT_VARIABLE}/x\n` });
  try {
    const sut = tree.script;
    const unset = run(sut, ['demo']);

    const result = run(sut, ['demo'], { CLAUDE_PLUGIN_ROOT: '/elsewhere/a', CRAFT_ROOT: '/elsewhere/b' });

    assert.strictEqual(result.status, 0, result.stderr);
    assert.strictEqual(result.stdout, unset.stdout);
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

test('Given a missing section after a valid one, when skill-text runs, then it names the file and prints nothing', () => {
  const tree = makeTree({ 'skills/demo/one.md': 'first\n' });
  try {
    const sut = tree.script;

    const result = run(sut, ['demo', 'one', 'absent']);

    assert.strictEqual(result.status, MISSING_EXIT);
    assert.strictEqual(result.stderr, 'skill-text: no file skills/demo/absent.md\n');
    assert.strictEqual(result.stdout, '');
  } finally {
    fs.rmSync(tree.base, { recursive: true, force: true });
  }
});

for (const [label, args] of USAGE_CASES) {
  test(`Given ${label}, when skill-text runs, then it exits with the usage line and prints nothing`, () => {
    const sut = SCRIPT;

    const result = run(sut, args);

    assert.strictEqual(result.status, USAGE_EXIT);
    assert.match(result.stderr, /^usage:/);
    assert.strictEqual(result.stdout, '');
  });
}

const MANIFEST = '.claude/workflow.md';
const ENTRY_RUN = 'demo';
const PHASE_LINE = /^- id: (\S+)$/gm;

const LESSON_PATH_CHARS = 120;

// The longest hint the lesson corpus rules allow, for the count the entry asks for.
async function largestLessonsHint() {
  const caps = await import('../engine/src/lesson.js');
  const head = `- ${'t'.repeat(caps.MAX_TITLE_CHARS)} — when ${'g'.repeat(caps.MAX_TRIGGER_CHARS)} → ${'p'.repeat(LESSON_PATH_CHARS)}`;
  const line = `  ${'h'.repeat(caps.MAX_LESSON_LINE_CHARS)}`;
  const lesson = [head, ...Array(caps.MAX_HOW_TO_APPLY_LINES).fill(line)].join('\n');
  return (args) => {
    const asked = Number(args[args.indexOf('--max') + 1]);
    return `Lessons (advisory — open the path for context and evidence):\n${`${lesson}\n`.repeat(asked)}`;
  };
}

// The ledger, git and the owner's lines are answered here, and the lessons when a text is
// given. Every other piece is the real one, under a pinned environment: nothing of the
// caller's own settings reaches it.
function inARunOfItsOwn(ledger, lessonsOf) {
  const answered = (stdout = '') => ({ code: 0, stdout, stderr: '' });
  return (file, args, input) => {
    if (file === 'git' || args[0].endsWith('owner-hint.js')) return answered();
    if (lessonsOf && args[0].endsWith('lessons-hint.js')) return answered(lessonsOf(args));
    if (args[0].endsWith('run-ledger.sh')) return answered(args[1] === 'locate' ? `${ENTRY_RUN} ${ledger}\n` : '');
    const child = spawnSync(file, args, { input, encoding: 'utf8', env: pinnedGitEnv() });
    return { code: child.status, stdout: child.stdout, stderr: child.stderr };
  };
}

async function loadEntry(lessonsOf) {
  const { main } = await import('../engine/src/phase-enter-main.js');
  const ledger = 'ledger.md';
  const scratchFolder = () => ({ standIn:path.join(os.tmpdir(), 'craft-enter.XXXXXX'), save: (name) => `${name}.txt` });
  const deps = {
    run: inARunOfItsOwn(ledger, lessonsOf),
    scratchFolder,
    readFile: (file) => (file === ledger ? '' : fs.readFileSync(path.join(ROOT, file), 'utf8')),
    env: {},
  };
  return (phase) => {
    const written = { stdout: '', stderr: '' };
    const sink = (name) => ({ write: (text) => { written[name] += text; } });
    const argv = [ENTRY_RUN, phase, '--skill', phase, '--manifest', MANIFEST];
    const status = main(argv, { stdout: sink('stdout'), stderr: sink('stderr') }, deps);
    return { phase, status, ...written };
  };
}

test('Given every phase of the default pipeline, when it is entered with this manifest, then the output holds its skill and stays under the bound', async () => {
  const phases = [...fs.readFileSync(PIPELINE, 'utf8').matchAll(PHASE_LINE)].map((match) => match[1]);
  const sut = await loadEntry(await largestLessonsHint());
  const before = process.cwd();
  process.chdir(ROOT);
  try {
    const result = phases.map(sut);

    assert.notStrictEqual(phases.length, 0);
    const offenders = result.filter(({ phase, status, stdout }) =>
      status !== 0 || stdout.length >= PHASE_SKILL_MAX_CHARS || !stdout.includes(`\n===== skill ${phase} =====\n`));
    assert.deepStrictEqual(offenders.map(({ phase, stderr }) => `${phase}: ${stderr}`), []);
  } finally {
    process.chdir(before);
  }
});

test('Given one phase and no stand-in for the lessons, when it is entered, then the real commands give its blocks', async () => {
  const sut = await loadEntry();
  const before = process.cwd();
  process.chdir(ROOT);
  try {
    const result = sut('design');

    assert.strictEqual(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('\n===== contract =====\n'), result.stdout);
    assert.ok(result.stdout.includes('\n===== skill design =====\n'), result.stdout);
  } finally {
    process.chdir(before);
  }
});

test('Given every procedure of the default pipeline, when skill-text prints it, then each stays under the bound with the root filled in', () => {
  const ids = [...fs.readFileSync(PIPELINE, 'utf8').matchAll(PROCEDURE_LINE)].map((match) => match[1]);
  const sut = SCRIPT;

  const result = ids.map((id) => ({ id, ...run(sut, [id]) }));

  assert.notStrictEqual(ids.length, 0);
  const offenders = result.filter(({ status, stdout }) =>
    status !== 0 || stdout.length >= PHASE_SKILL_MAX_CHARS || stdout.includes(PLUGIN_ROOT_VARIABLE));
  assert.deepStrictEqual(offenders.map(({ id }) => id), []);
});
