'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REVIEW_CONTEXT = /^phases:\n(?: .*\n)*? {2}review:\n {4}context: (\S+)$/m;
const SCRIPT_CALL = /^ {4}bash (scripts\/\S+) <base>$/m;

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function reviewContextPath() {
  const match = REVIEW_CONTEXT.exec(read('.claude/workflow.md'));
  assert.ok(match, '.claude/workflow.md declares no phases.review.context');
  return match[1];
}

test('Given the manifest of this repository, when its review context is read, then it names a tracked file', () => {
  const sut = reviewContextPath();

  // The repository of this file, whatever repository the environment names.
  const tracked = execFileSync('git', ['ls-files', '--', sut], { cwd: ROOT, env: { PATH: process.env.PATH }, encoding: 'utf8' });

  assert.strictEqual(tracked, `${sut}\n`);
});

test('Given the review context file inside a longer prompt, when another dimension reads it, then it skips to the end of the file and no further', () => {
  const paragraphs = read(reviewContextPath()).trimEnd().split('\n\n');
  const [title, firstParagraph] = paragraphs;

  assert.strictEqual(title, '# Review context for the tests dimension only');
  assert.strictEqual(firstParagraph, 'If your dimension is not `tests`, skip to the line that says where this context ends: nothing before it\nis for you.');
  assert.strictEqual(paragraphs.at(-1), 'The context for the tests dimension ends here. What follows is for every dimension.');
});

test('Given the review context file, when its command is read, then the script it calls exists', () => {
  const match = SCRIPT_CALL.exec(read(reviewContextPath()));

  assert.ok(match, 'the context file holds no script call');
  assert.ok(fs.existsSync(path.join(ROOT, match[1])), `${match[1]} does not exist`);
});
