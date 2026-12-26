import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, matchesGlob, relative } from 'node:path';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONFIG_PATH = join(REPO_ROOT, 'engine', 'stryker.conf.json');

// A mutation run must load the tests that cover what it mutates and nothing
// else: a binding-wide glob drags in probe suites that spawn the real agent
// CLI, and on a machine where that CLI is installed the dry run hangs until
// Stryker times out. Pairing each mutated source with its own test file keeps
// the run hermetic.
function adapterSources(config) {
  return config.mutate.filter((path) => path.startsWith('adapters/'));
}

function expectedTestFileFor(sourcePath) {
  return sourcePath.replace('/src/', '/test/').replace(/\.js$/, '.test.js');
}

test('Given engine/stryker.conf.json, when every adapters/ mutate entry is inspected, then its own test file is listed in tap.testFiles', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const sources = adapterSources(sut);

  assert.ok(sources.length > 0, 'expected at least one adapters/ mutate entry to check');
  for (const source of sources) {
    const expected = expectedTestFileFor(source);
    assert.ok(
      sut.tap.testFiles.includes(expected),
      `mutate names ${source} but tap.testFiles is missing its covering test ${expected}`
    );
  }
});

test('Given engine/stryker.conf.json, when tap.testFiles is inspected, then it lists no adapters/ entry without a matching mutate source', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const expected = new Set(adapterSources(sut).map(expectedTestFileFor));
  const adapterTestFiles = sut.tap.testFiles.filter((path) => path.startsWith('adapters/'));

  for (const testFile of adapterTestFiles) {
    assert.ok(
      expected.has(testFile),
      `tap.testFiles names ${testFile} but no adapters/ mutate entry is covered by it`
    );
  }
});

test('Given engine/stryker.conf.json, when tap.testFiles names adapter tests, then no entry is a binding-wide glob', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const globbed = sut.tap.testFiles.filter((path) => path.startsWith('adapters/') && path.includes('*'));

  assert.deepEqual(globbed, [], 'adapter test globs pull in CLI-spawning suites and hang the dry run');
});

test('Given engine/stryker.conf.json, when every referenced path is resolved, then each one exists on disk', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const concrete = [...adapterSources(sut), ...sut.tap.testFiles.filter((p) => p.startsWith('adapters/'))];

  for (const path of concrete) {
    assert.ok(existsSync(join(REPO_ROOT, path)), `stryker.conf.json references ${path}, which does not exist`);
  }
});

test('Given the pi adapter directory, when stryker.conf.json is looked up inside it, then it does not exist', () => {
  const sut = join(REPO_ROOT, 'adapters/pi/stryker.conf.json');

  assert.equal(existsSync(sut), false, 'adapters/pi/stryker.conf.json is an orphaned config wired into no runner');
});

test('Given the known binding directories, when each is checked for its own stryker.conf.json, then none resolves', () => {
  const bindingDirs = ['codex', 'copilot', 'opencode', 'pi'];

  const sut = bindingDirs
    .map((dir) => join(REPO_ROOT, 'adapters', dir, 'stryker.conf.json'))
    .filter((path) => existsSync(path));

  assert.deepEqual(sut, [], 'no adapters/*/stryker.conf.json should exist; engine/stryker.conf.json is the single mutation config');
});

const DIFFERENTIAL_TEST = 'engine/test/guards/shell-git-invocations.differential.test.js';
const CODEX_DIFFERENTIAL_TEST = 'adapters/codex/test/git-guard.differential.test.js';
const PARSER_UNIT_TEST = 'engine/test/guards/shell-git-invocations.test.js';

function matchingPatterns(config, path) {
  return config.tap.testFiles.filter((pattern) => matchesGlob(path, pattern));
}

test('Given engine/stryker.conf.json, when its tap.testFiles patterns are matched against the differential fuzz file, then none matches', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const result = matchingPatterns(sut, DIFFERENTIAL_TEST);

  assert.deepEqual(result, []);
});

test('Given engine/stryker.conf.json, when its tap.testFiles patterns are matched against the codex guard differential fuzz file, then none matches', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const result = matchingPatterns(sut, CODEX_DIFFERENTIAL_TEST);

  assert.deepEqual(result, []);
});

test('Given engine/stryker.conf.json, when its tap.testFiles patterns are matched against the parser unit test file, then exactly one matches', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const result = matchingPatterns(sut, PARSER_UNIT_TEST);

  assert.equal(result.length, 1);
});

const ENGINE_TEST_DIR = join(REPO_ROOT, 'engine', 'test');
const DIFFERENTIAL_SUFFIX = '.differential.test.js';

function engineTestFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return engineTestFiles(path);
    return entry.name.endsWith('.test.js') ? [relative(REPO_ROOT, path).split('\\').join('/')] : [];
  });
}

test('Given every engine test file, when matched against the tap.testFiles patterns, then only the differential files are excluded', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  const files = engineTestFiles(ENGINE_TEST_DIR);

  const result = files.filter((file) => matchingPatterns(sut, file).length > 0);

  assert.ok(files.some((file) => file.endsWith(DIFFERENTIAL_SUFFIX)), 'the enumeration found no differential file');
  assert.deepEqual(
    result.sort(),
    files.filter((file) => !file.endsWith(DIFFERENTIAL_SUFFIX)).sort()
  );
});

// Claude Code writes this file when it loads the mod. Stryker rewrites any
// tsconfig it finds in the project and imports `typescript` to do so, which the
// engine does not install, so the run dies before the first mutant.
const GENERATED_TSCONFIG = '/tsconfig.json';

test('Given engine/stryker.conf.json, when its ignorePatterns are read, then the generated root tsconfig.json is ignored', () => {
  const sut = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  const result = sut.ignorePatterns ?? [];

  assert.ok(result.includes(GENERATED_TSCONFIG));
});
