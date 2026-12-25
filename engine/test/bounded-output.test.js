import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeOutput, layOut } from '../src/bounded-output.js';
import { seeded } from '../test-helpers/seeded-random.js';

const STAND_IN = '/scratch/tool.XXXXXX';
const FRAME = { label: 'tool', head: ['tool: first line'], standIn: STAND_IN };
const AMPLE = 10_000;

const blockOf = (name, size) => ({ name, title: `${name} title`, text: 'x'.repeat(size) });

function folderSpy() {
  const saved = [];
  return {
    saved,
    standIn: STAND_IN,
    save(name, text) {
      saved.push({ name, text });
      return `/scratch/tool.a1b2c3/${name}.txt`;
    },
  };
}

test('Given blocks that fit, when they are laid out, then all are printed under a header that names them', () => {
  const blocks = [
    { name: 'contract', title: 'contract', text: 'one' },
    { name: 'skill', title: 'skill design', text: 'two\n' },
  ];
  const sut = composeOutput;

  const result = sut(FRAME, blocks, AMPLE, folderSpy());

  assert.equal(result, [
    'tool: first line',
    'tool: printed below: contract, skill',
    '===== contract =====',
    'one',
    '===== skill design =====',
    'two',
    '',
  ].join('\n'));
});

test('Given a total of exactly the limit, when the blocks are laid out, then nothing is left out', () => {
  const blocks = [blockOf('contract', 50), blockOf('lessons', 50)];
  const limit = composeOutput(FRAME, blocks, AMPLE, folderSpy()).length;
  const sut = layOut;

  const result = sut(FRAME, blocks, limit);

  assert.deepEqual(result, { printed: blocks, leftOut: [] });
});

test('Given one character over the limit, when the blocks are laid out, then the last block is left out', () => {
  const blocks = [blockOf('contract', 500), blockOf('lessons', 500)];
  const limit = composeOutput(FRAME, blocks, AMPLE, folderSpy()).length - 1;
  const sut = layOut;

  const result = sut(FRAME, blocks, limit);

  assert.deepEqual(result, { printed: [blocks[0]], leftOut: [blocks[1]] });
});

test('Given a last block shorter than its left-out line, when all fit at exactly the limit, then nothing is left out', () => {
  const blocks = [blockOf('contract', 500), blockOf('lessons', 1)];
  const limit = composeOutput(FRAME, blocks, AMPLE, folderSpy()).length;
  const sut = layOut;

  const result = sut(FRAME, blocks, limit);

  assert.deepEqual(result, { printed: blocks, leftOut: [] });
});

test('Given a first block over the limit alone, when the blocks are laid out, then it is left out and the next ones are printed', () => {
  const blocks = [blockOf('contract', 2000), blockOf('lessons', 100), blockOf('owner', 100)];
  const sut = layOut;

  const result = sut(FRAME, blocks, 1000);

  assert.deepEqual(result, { printed: [blocks[1], blocks[2]], leftOut: [blocks[0]] });
});

test('Given a long header, when the blocks are laid out, then it counts', () => {
  const blocks = [blockOf('contract', 200), blockOf('lessons', 200)];
  const longFrame = { ...FRAME, head: ['h'.repeat(400)] };
  const sut = layOut;

  const result = sut(longFrame, blocks, 800);

  assert.deepEqual(result, { printed: [blocks[0]], leftOut: [blocks[1]] });
});

test('Given a block that does not fit, when the output is composed, then it is saved and its line names the path and the size', () => {
  const blocks = [blockOf('contract', 2000)];
  const folder = folderSpy();
  const sut = composeOutput;

  const result = sut(FRAME, blocks, 1000, folder);

  assert.equal(result, [
    'tool: first line',
    'tool: contract saved, read it whole: /scratch/tool.a1b2c3/contract.txt (2000 characters)',
    'tool: printed below: nothing',
    '',
  ].join('\n'));
  assert.deepEqual(folder.saved, [{ name: 'contract', text: blocks[0].text }]);
});

test('Given a left-out block with a print call, when the output is composed, then its line names the call and nothing is saved', () => {
  const blocks = [{ ...blockOf('skill', 2000), printCall: 'print-skill design' }];
  const folder = folderSpy();
  const sut = composeOutput;

  const result = sut(FRAME, blocks, 1000, folder);

  assert.ok(result.includes('\ntool: skill left out, print it in a call of its own: print-skill design\n'));
  assert.deepEqual(folder.saved, []);
});

test('Given seeded block sizes under a small header, when the output is composed, then it stays within the limit and every block is printed or named', () => {
  const random = seeded(7);
  const sut = composeOutput;

  for (let round = 0; round < 500; round += 1) {
    const limit = 600 + Math.floor(random() * 2000);
    const blocks = ['contract', 'lessons', 'owner', 'skill']
      .map((name) => blockOf(name, Math.floor(random() * 1500)));

    const result = sut(FRAME, blocks, limit, folderSpy());

    assert.ok(result.length <= limit, `round ${round}: ${result.length} > ${limit}`);
    for (const { name, title } of blocks) {
      const printed = result.includes(`===== ${title} =====\n`);
      const named = result.includes(`tool: ${name} saved, `);
      assert.notEqual(printed, named, `round ${round}: ${name}`);
    }
  }
});
