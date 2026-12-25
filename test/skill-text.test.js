'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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

test('Given every procedure of the default pipeline, when skill-text prints it, then each stays under the bound with the root filled in', () => {
  const ids = [...fs.readFileSync(PIPELINE, 'utf8').matchAll(PROCEDURE_LINE)].map((match) => match[1]);
  const sut = SCRIPT;

  const result = ids.map((id) => ({ id, ...run(sut, [id]) }));

  assert.notStrictEqual(ids.length, 0);
  const offenders = result.filter(({ status, stdout }) =>
    status !== 0 || stdout.length >= PHASE_SKILL_MAX_CHARS || stdout.includes(PLUGIN_ROOT_VARIABLE));
  assert.deepStrictEqual(offenders.map(({ id }) => id), []);
});
