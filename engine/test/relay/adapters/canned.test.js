import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCannedAdapter } from '../../../src/relay/adapters/canned.js';

const lane = { id: 'a', project: 'craft', task: 'task one' };

const single = { question: 'Pick one?', options: ['A', 'B', 'C'], multiSelect: false };
const multi = { question: 'Pick many?', options: ['A', 'B', 'C'], multiSelect: true };

const collect = async (sut, questions) => {
  const postRef = await sut.post(lane, { kind: 'question', body: { questions } });
  const result = [];
  for await (const candidate of sut.candidates(postRef)) result.push(candidate);
  return result;
};

describe('canned adapter', () => {
  it('Given choice 2 and a single-select question, When its candidates are read, Then one candidate carries label B from author canned at question 0', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 2 });

    // Act
    const result = await collect(sut, [single]);

    // Assert
    assert.equal(result.length, 1);
    assert.equal(result[0].value, 'B');
    assert.equal(result[0].authorId, 'canned');
    assert.equal(result[0].questionIndex, 0);
  });

  it('Given choice 1 and a multi-select question, When its candidates are read, Then the value is a one-label array', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1 });

    // Act
    const result = await collect(sut, [multi]);

    // Assert
    assert.deepEqual(result[0].value, ['A']);
  });

  it('Given a script naming the question, When its candidates are read, Then the scripted value wins over the index', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1, script: { 'Pick one?': 'C' } });

    // Act
    const result = await collect(sut, [single]);

    // Assert
    assert.equal(result[0].value, 'C');
  });

  it('Given two questions, When candidates are read, Then each candidate carries its own question index', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1 });

    // Act
    const result = await collect(sut, [single, multi]);

    // Assert
    assert.deepEqual(result.map((c) => c.questionIndex), [0, 1]);
  });

  it('Given two posts, When each is made, Then their ids differ and settle and notice resolve', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1 });

    // Act
    const first = await sut.post(lane, { kind: 'question', body: { questions: [single] } });
    const second = await sut.post(lane, { kind: 'question', body: { questions: [single] } });

    // Assert
    assert.notEqual(first.id, second.id);
    assert.equal(await sut.settle(first, { expired: true }), undefined);
    assert.equal(await sut.notice(first, 'hi'), undefined);
  });

  it('Given two posts, When each is made, Then the ids count up from canned-1', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1 });

    // Act
    const first = await sut.post(lane, { kind: 'question', body: { questions: [single] } });
    const second = await sut.post(lane, { kind: 'question', body: { questions: [single] } });

    // Assert
    assert.deepEqual([first.id, second.id], ['canned-1', 'canned-2']);
  });

  it('Given a post and its candidates, When they are made, Then each carries the current time as an ISO string', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 0, choice: 1 });
    const before = Date.now();

    // Act
    const postRef = await sut.post(lane, { kind: 'question', body: { questions: [single] } });
    const [candidate] = await collect(sut, [single]);

    // Assert
    for (const at of [postRef.at, candidate.at]) {
      assert.equal(new Date(at).toISOString(), at);
      assert.ok(Date.parse(at) >= before);
    }
  });

  it('Given a delay in seconds, When the candidates are read, Then the wait is that many milliseconds', async () => {
    // Arrange
    const sut = createCannedAdapter({ delayS: 3, choice: 1 });
    const waits = [];
    const realSet = globalThis.setTimeout;
    globalThis.setTimeout = (callback, ms) => {
      waits.push(ms);
      return realSet(callback, 0);
    };

    try {
      // Act
      await collect(sut, [single]);

      // Assert
      assert.deepEqual(waits, [3000]);
    } finally {
      globalThis.setTimeout = realSet;
    }
  });
});
