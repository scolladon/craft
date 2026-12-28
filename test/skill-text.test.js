'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createTmpGitRepo, pinnedGitEnv } = require('./helpers/tmp-git-repo');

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
    assert.ok(asked > 0, 'no lesson count asked');
    return `Lessons (advisory — open the path for context and evidence):\n${`${lesson}\n`.repeat(asked)}`;
  };
}

const FIXTURE_LESSON_TITLE = 'A committed lesson';
const FIXTURE_LESSON = [
  '---', "subjects: ['engine/**']", 'phases: [design]', 'kind: trap', 'trigger: designing',
  "evidence: ['README.md']", 'source: { run: some-run, phase: design, date: 2026-10-19 }',
  'status: active', 'last-verified: 2026-10-19', '---', '', `# 001 — ${FIXTURE_LESSON_TITLE}`, '',
  '## Context', 'Why.', '', '## Lesson', 'What.', '', '## How to apply', '- Do it.', '',
  '## Evidence', 'Where.', '',
].join('\n');

// One lesson committed on `main`, in the folder this manifest names.
function repoWithALesson() {
  const { root, env, cleanup } = createTmpGitRepo([]);
  const lesson = path.join(root, 'docs/contributing/lessons/001-committed.md');
  fs.mkdirSync(path.dirname(lesson), { recursive: true });
  fs.writeFileSync(lesson, FIXTURE_LESSON);
  const git = (...args) => execFileSync('git',
    ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { env });
  git('checkout', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return { root, cleanup };
}

// The ledger, git and the owner's lines are answered here. The lessons are the stand-in text,
// or the real bin run in the given folder. Every other piece is the real one, under a pinned
// environment: nothing of the caller's own settings reaches it.
function inARunOfItsOwn(ledger, { lessonsOf, lessonsRepo }) {
  const answered = (stdout = '') => ({ code: 0, stdout, stderr: '' });
  return (file, args, input) => {
    if (file === 'git' || args[0].endsWith('owner-hint.js')) return answered();
    if (lessonsOf && args[0].endsWith('lessons-hint.js')) return answered(lessonsOf(args));
    if (args[0].endsWith('run-ledger.sh')) return answered(args[1] === 'locate' ? `${ENTRY_RUN} ${ledger}\n` : '');
    const cwd = args[0].endsWith('lessons-hint.js') ? lessonsRepo : undefined;
    const child = spawnSync(file, args, { cwd, input, encoding: 'utf8', env: pinnedGitEnv() });
    return { code: child.status, stdout: child.stdout, stderr: child.stderr };
  };
}

async function loadEntry({ touched = [], manifest = MANIFEST, ...lessons }) {
  const { main } = await import('../engine/src/phase-enter-main.js');
  const ledger = 'ledger.md';
  const scratchFolder = () => ({ standIn:path.join(os.tmpdir(), 'craft-enter.XXXXXX'), save: (name) => `${name}.txt` });
  const deps = {
    run: inARunOfItsOwn(ledger, lessons),
    scratchFolder,
    readFile: (file) => (file === ledger ? '' : fs.readFileSync(path.resolve(ROOT, file), 'utf8')),
    env: {},
  };
  return (phase) => {
    const written = { stdout: '', stderr: '' };
    const sink = (name) => ({ write: (text) => { written[name] += text; } });
    const paths = touched.flatMap((file) => ['--path', file]);
    const argv = [ENTRY_RUN, phase, '--skill', phase, '--manifest', manifest, ...paths];
    const status = main(argv, { stdout: sink('stdout'), stderr: sink('stderr') }, deps);
    return { phase, status, ...written };
  };
}

test('Given every phase of the default pipeline, when it is entered with this manifest, then the output holds its skill and stays under the bound', async () => {
  const phases = [...fs.readFileSync(PIPELINE, 'utf8').matchAll(PHASE_LINE)].map((match) => match[1]);
  const sut = await loadEntry({ lessonsOf: await largestLessonsHint() });
  const before = process.cwd();
  process.chdir(ROOT);
  try {
    const result = phases.map(sut);

    assert.notStrictEqual(phases.length, 0);
    const offenders = result.filter(({ phase, status, stdout }) =>
      status !== 0 || stdout.length >= PHASE_SKILL_MAX_CHARS || !stdout.includes(`\n===== skill ${phase} =====\n`)
        || !stdout.includes('\n===== lessons =====\n'));
    assert.deepStrictEqual(offenders.map(({ phase, stderr }) => `${phase}: ${stderr}`), []);
  } finally {
    process.chdir(before);
  }
});

const REFERENCE_KEY = 'reference: git 2.56.1';
const REFERENCE_LINE = 'Reference: the product must match git 2.56.1.';
const FENCE = '---\n';

// This repo's manifest with one more key, in a folder of its own.
function manifestWithAReference() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'craft-reference-'));
  const file = path.join(base, 'workflow.md');
  const own = fs.readFileSync(path.join(ROOT, MANIFEST), 'utf8');
  assert.ok(own.startsWith(FENCE), 'the manifest of this repo opens with a fence');
  fs.writeFileSync(file, `${FENCE}${REFERENCE_KEY}\n${own.slice(FENCE.length)}`);
  return { file, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

test('Given a manifest that names a reference, when the decisions phase is entered, then the output holds the reference line and stays under the bound', async () => {
  const manifest = manifestWithAReference();
  const sut = await loadEntry({ lessonsOf: await largestLessonsHint(), manifest: manifest.file });
  const before = process.cwd();
  process.chdir(ROOT);
  try {
    const result = sut('decisions');

    assert.strictEqual(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(REFERENCE_LINE), result.stdout);
    assert.ok(result.stdout.includes('\n===== skill decisions =====\n'), result.stdout);
    assert.ok(result.stdout.length < PHASE_SKILL_MAX_CHARS, `${result.stdout.length} characters`);
  } finally {
    process.chdir(before);
    manifest.cleanup();
  }
});

test('Given one phase and no stand-in for the lessons, when it is entered, then the real commands give its blocks', async () => {
  const repo = repoWithALesson();
  const sut = await loadEntry({ lessonsRepo: repo.root, touched: ['engine/src/x.js'] });
  const before = process.cwd();
  process.chdir(ROOT);
  try {
    const result = sut('design');

    assert.strictEqual(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('\n===== contract =====\n'), result.stdout);
    assert.ok(result.stdout.includes('\n===== lessons =====\n'), result.stdout);
    assert.ok(result.stdout.includes(FIXTURE_LESSON_TITLE), result.stdout);
    assert.ok(result.stdout.includes('\n===== skill design =====\n'), result.stdout);
  } finally {
    process.chdir(before);
    repo.cleanup();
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
