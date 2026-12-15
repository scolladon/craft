import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as tick } from 'node:timers/promises';
import { EXPIRED_NOTICE, REPLY_GRAMMAR, UNROUTABLE_NOTICE } from '../../src/relay/core.js';
import { createRelay, scopedKey } from '../../src/relay/relay.js';

const NOW = () => Date.parse('2026-01-01T00:00:00.000Z');
const AT = '2026-01-01T00:00:01.000Z';
const lane = { id: 'a', project: 'p', task: 't' };
const twoQuestions = {
  key: 'sid:k',
  kind: 'question',
  body: {
    questions: [
      { question: 'Pick one?', options: ['A', 'B'], multiSelect: false },
      { question: 'Pick two?', options: ['X', 'Y'], multiSelect: false },
    ],
  },
};
const oneQuestion = { key: 'sid:p', kind: 'question', body: { questions: [{ question: 'Go?', options: ['allow', 'deny'], multiSelect: false }] } };

const fakeAdapter = () => {
  const queue = [];
  let wake;
  const calls = { post: [], settle: [], notice: [] };
  const adapter = {
    botId: 'bot',
    post: async (l, ask) => {
      calls.post.push({ lane: l, ask });
      return { id: `p${calls.post.length}`, at: AT };
    },
    candidates: async function* () {
      for (;;) {
        while (queue.length > 0) yield queue.shift();
        await new Promise((resolve) => { wake = resolve; });
      }
    },
    settle: async (ref, outcome) => calls.settle.push(outcome),
    notice: async (ref, text) => calls.notice.push(text),
  };
  const push = async (candidate) => {
    queue.push({ authorName: 'n', at: AT, ...candidate });
    wake?.();
    await tick(10);
  };
  return { adapter, calls, push };
};

const waiter = () => {
  const replies = [];
  return { replies, deliver: (reply) => replies.push(reply), onClose: () => {} };
};

const fakeTimers = () => {
  const pending = new Map();
  let next = 0;
  const delays = new Map();
  const schedule = (callback, ms) => {
    next += 1;
    pending.set(next, callback);
    delays.set(next, ms);
    return next;
  };
  return {
    setTimeout: schedule,
    clearTimeout: (id) => pending.delete(id),
    setInterval: schedule,
    clearInterval: (id) => pending.delete(id),
    live: () => [...pending.keys()],
    delayOf: (id) => delays.get(id),
    fire: async (id) => {
      const callback = pending.get(id);
      await callback();
    },
  };
};

const setup = (authority = { allowList: ['u1', 'u2', 'boss'] }) => {
  const fake = fakeAdapter();
  const lines = [];
  const timers = fakeTimers();
  const sut = createRelay({ adapter: fake.adapter, authority, log: (l) => lines.push(l), now: NOW, timers });
  return { ...fake, sut, lines, timers };
};

const closableWaiter = () => {
  const closers = [];
  return { ...waiter(), onClose: (listener) => closers.push(listener), close: () => closers.forEach((c) => c()) };
};

const bothAnswers = { ok: true, answers: { 'Pick one?': 'A', 'Pick two?': 'Y' }, authors: { 'Pick one?': 'ann', 'Pick two?': 'bob' } };

const answerBoth = async (push) => {
  await push({ questionIndex: 0, value: 'A', authorId: 'u1', authorName: 'ann' });
  await push({ questionIndex: 1, value: 'Y', authorId: 'u2', authorName: 'bob' });
};

describe('scopedKey', () => {
  const HEX_DIGEST = /^[0-9a-f]{64}$/;
  const bodyOf = (question) => ({ questions: [{ question, options: ['A'], multiSelect: false }] });

  it('Given a request on a lane, When its key is scoped, Then it is the lane id, the client key and the hex sha256 of the body', () => {
    // Arrange
    const sut = scopedKey;

    // Act
    const result = sut({ key: 'sid:k', body: bodyOf('Pick?') }, { id: 'a' });

    // Assert
    const [laneId, session, clientKey, digest] = result.split(':');
    assert.deepEqual([laneId, session, clientKey], ['a', 'sid', 'k']);
    assert.match(digest, HEX_DIGEST);
  });

  it('Given the same client key with two bodies and on two lanes, When scoped, Then the three keys differ', () => {
    // Arrange
    const sut = scopedKey;

    // Act
    const result = [
      sut({ key: 'sid:k', body: bodyOf('Pick?') }, { id: 'a' }),
      sut({ key: 'sid:k', body: bodyOf('Other?') }, { id: 'a' }),
      sut({ key: 'sid:k', body: bodyOf('Pick?') }, { id: 'b' }),
    ];

    // Assert
    assert.equal(new Set(result).size, 3);
  });
});

describe('relay', () => {
  it('Given a two-question ask, When allowed candidates answer both, Then it posts once and delivers both answers with their authors', async () => {
    // Arrange
    const { sut, calls, push } = setup();
    const first = waiter();
    const second = waiter();
    await sut.ask(lane, twoQuestions, first);
    await sut.ask(lane, twoQuestions, second);

    // Act
    await push({ questionIndex: 0, value: 'A', authorId: 'u1', authorName: 'ann' });
    await push({ questionIndex: 1, value: 'Y', authorId: 'u2', authorName: 'bob' });

    // Assert
    const expected = { ok: true, answers: { 'Pick one?': 'A', 'Pick two?': 'Y' }, authors: { 'Pick one?': 'ann', 'Pick two?': 'bob' } };
    assert.equal(calls.post.length, 1);
    assert.deepEqual(first.replies, [expected]);
    assert.deepEqual(second.replies, [expected]);
  });

  it('Given a settled question, When another allowed user answers it, Then they get already answered by the winner and nothing is redelivered', async () => {
    // Arrange
    const { sut, calls, push } = setup();
    const w = waiter();
    await sut.ask(lane, { ...twoQuestions, body: { questions: [twoQuestions.body.questions[0]] } }, w);
    await push({ questionIndex: 0, value: 'A', authorId: 'u1', authorName: 'ann' });

    // Act
    await push({ questionIndex: 0, value: 'B', authorId: 'u2', authorName: 'bob' });

    // Assert
    assert.equal(w.replies.length, 1);
    assert.deepEqual(calls.notice, ['already answered by ann']);
  });

  it('Given an adapter whose settle throws, When the winning answer arrives, Then the waiter still gets its reply and settle-failed is logged', async () => {
    // Arrange
    const { sut, adapter, push, lines } = setup();
    adapter.settle = async () => { throw new Error('chat.update 503'); };
    const asker = waiter();
    await sut.ask(lane, oneQuestion, asker);

    // Act
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Assert
    assert.deepEqual(asker.replies, [{ ok: true, answers: { 'Go?': 'allow' }, authors: { 'Go?': 'chief' } }]);
    assert.ok(lines.some((l) => l === 'settle-failed key=sid:p error=chat.update 503'));
  });

  it('Given an adapter whose settle never resolves, When the winning answer arrives, Then the waiter still gets its reply', async () => {
    // Arrange
    const { sut, adapter, push } = setup();
    adapter.settle = () => new Promise(() => {});
    const asker = waiter();
    await sut.ask(lane, oneQuestion, asker);

    // Act
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Assert
    assert.deepEqual(asker.replies, [{ ok: true, answers: { 'Go?': 'allow' }, authors: { 'Go?': 'chief' } }]);
  });

  for (const [title, hasLeft, logged] of [['a waiter', false, 'deliver'], ['no waiter left', true, 'settled-undelivered']]) {
    it(`Given an ask with ${title}, When it is answered, Then the log has only ${logged} for its key`, async () => {
      // Arrange
      const { sut, push, lines } = setup();
      const asker = closableWaiter();
      await sut.ask(lane, oneQuestion, asker);
      if (hasLeft) asker.close();

      // Act
      await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

      // Assert
      const result = lines.filter((l) => /^(deliver|settled-undelivered) /.test(l));
      assert.deepEqual(result, [`${logged} key=sid:p author=chief answerAt=${AT}`]);
    });
  }

  it('Given an unlisted author, When they answer, Then nothing is delivered, the log has ignored author, and no notice is posted', async () => {
    // Arrange
    const { sut, calls, push, lines } = setup();
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);

    // Act
    await push({ questionIndex: 0, value: 'A', authorId: 'stranger', authorName: 's' });

    // Assert
    assert.equal(w.replies.length, 0);
    assert.equal(calls.notice.length, 0);
    assert.ok(lines.some((l) => l.includes('ignored author=stranger key=sid:k')));
  });

  it('Given an allowed free-text reply that addresses no question of a two-question ask, When it arrives, Then the grammar notice is posted and nothing delivered', async () => {
    // Arrange
    const { sut, calls, push } = setup();
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);

    // Act
    await push({ text: 'hello there', authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.deepEqual(calls.notice, [REPLY_GRAMMAR]);
    assert.equal(w.replies.length, 0);
  });

  it('Given text an allowed author typed that the adapter could not route, When it arrives, Then one notice is posted and no answer is taken', async () => {
    // Arrange
    const { sut, calls, push } = setup();
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);

    // Act
    await push({ unroutable: true, authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.deepEqual(calls.notice, [UNROUTABLE_NOTICE]);
    assert.equal(w.replies.length, 0);
  });

  for (const authorId of ['stranger', 'bot']) {
    it(`Given text ${authorId} typed that the adapter could not route, When it arrives, Then no notice is posted`, async () => {
      // Arrange
      const { sut, calls, push } = setup();
      await sut.ask(lane, twoQuestions, waiter());

      // Act
      await push({ unroutable: true, authorId, authorName: 'x' });

      // Assert
      assert.deepEqual(calls.notice, []);
    });
  }

  it('Given an adapter whose notice rejects, When unroutable text then a real answer arrive, Then the failure is logged and the answer is still delivered', async () => {
    // Arrange
    const { sut, adapter, push, lines } = setup();
    adapter.notice = async () => { throw new Error('chat 503'); };
    const w = waiter();
    await sut.ask(lane, oneQuestion, w);
    await push({ unroutable: true, authorId: 'boss', authorName: 'chief' });

    // Act
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Assert
    assert.deepEqual(w.replies, [{ ok: true, answers: { 'Go?': 'allow' }, authors: { 'Go?': 'chief' } }]);
    assert.ok(lines.includes('notice-failed key=sid:p error=chat 503'));
  });

  it('Given a notice that rejects once on off-grammar text, When a valid reply follows, Then it is delivered', async () => {
    // Arrange
    const { sut, adapter, calls, push, lines } = setup();
    const postNotice = adapter.notice;
    adapter.notice = async () => {
      adapter.notice = postNotice;
      throw new Error('chat 503');
    };
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);
    await push({ text: 'hello there', authorId: 'u1', authorName: 'ann' });

    // Act
    await push({ text: 'Q1: A\nQ2: Y', authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.deepEqual(w.replies, [{ ok: true, answers: { 'Pick one?': 'A', 'Pick two?': 'Y' }, authors: { 'Pick one?': 'ann', 'Pick two?': 'ann' } }]);
    assert.ok(lines.includes('notice-failed key=sid:k error=chat 503'));
    assert.deepEqual(calls.notice, []);
  });

  it('Given a notice that rejects on an already answered question, When the other question is answered, Then both answers are delivered', async () => {
    // Arrange
    const { sut, adapter, push, lines } = setup();
    adapter.notice = async () => { throw new Error('chat 503'); };
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);
    await push({ questionIndex: 0, value: 'A', authorId: 'u1', authorName: 'ann' });
    await push({ questionIndex: 0, value: 'B', authorId: 'u2', authorName: 'bob' });

    // Act
    await push({ questionIndex: 1, value: 'Y', authorId: 'u2', authorName: 'bob' });

    // Assert
    assert.deepEqual(w.replies, [bothAnswers]);
    assert.ok(lines.includes('notice-failed key=sid:k error=chat 503'));
  });

  it('Given a structured candidate whose value is not an option label, When it arrives, Then it is dropped and logged invalid-value', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const w = waiter();
    await sut.ask(lane, twoQuestions, w);

    // Act
    await push({ questionIndex: 0, value: 'Z', authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.equal(w.replies.length, 0);
    assert.ok(lines.some((l) => l.includes('invalid-value author=u1')));
  });

  it('Given a multi-select question, When a submit with no box checked arrives and a real selection follows, Then the empty one is logged invalid-value and the real one is delivered', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const w = waiter();
    const multi = { key: 'sid:m', kind: 'question', body: { questions: [{ question: 'Which?', options: ['A', 'B'], multiSelect: true }] } };
    await sut.ask(lane, multi, w);

    // Act
    await push({ questionIndex: 0, value: [], authorId: 'u1', authorName: 'ann' });
    const afterEmpty = w.replies.length;
    await push({ questionIndex: 0, value: ['A', 'B'], authorId: 'u2', authorName: 'bob' });

    // Assert
    assert.equal(afterEmpty, 0);
    assert.ok(lines.some((l) => l.includes('invalid-value author=u1 key=sid:m')));
    assert.deepEqual(w.replies, [{ ok: true, answers: { 'Which?': ['A', 'B'] }, authors: { 'Which?': 'bob' } }]);
  });

  it('Given a resolved oneQuestion, When the same key is asked again, Then it is posted afresh', async () => {
    // Arrange
    const { sut, calls, push } = setup();
    await sut.ask(lane, oneQuestion, waiter());
    await push({ questionIndex: 0, value: 'deny', authorId: 'boss', authorName: 'chief' });

    // Act
    await sut.ask(lane, oneQuestion, waiter());

    // Assert
    assert.equal(calls.post.length, 2);
  });

  it('Given the bot own post, When it arrives as a candidate, Then it is dropped without log or notice', async () => {
    // Arrange
    const { sut, calls, push, lines } = setup();
    await sut.ask(lane, twoQuestions, waiter());

    // Act
    await push({ text: 'x', authorId: 'bot', authorName: 'bot' });

    // Assert
    assert.equal(calls.notice.length, 0);
    assert.ok(!lines.some((l) => l.includes('ignored')));
  });

  it('Given a question just settled, When the same key is asked again, Then it is posted afresh and nothing is recovered', async () => {
    // Arrange
    const { sut, calls, push, lines } = setup();
    await sut.ask(lane, twoQuestions, waiter());
    await answerBoth(push);

    // Act
    await sut.ask(lane, twoQuestions, waiter());

    // Assert
    assert.equal(calls.post.length, 2);
    assert.equal(lines.filter((l) => l.startsWith('post key=sid:k ')).length, 2);
    assert.ok(!lines.some((l) => l.startsWith('recover')));
  });

  it('Given an unsettled ask whose last waiter disconnects, When 120 s pass, Then the post is settled expired and the expired notice is posted', async () => {
    // Arrange
    const { sut, calls, timers, lines } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();

    // Act
    await timers.fire(timers.live().at(-1));
    await tick(10);

    // Assert
    assert.deepEqual(calls.settle, [{ expired: true }]);
    assert.deepEqual(calls.notice, [EXPIRED_NOTICE]);
    assert.ok(lines.some((l) => l.startsWith('expired key=')));
  });

  it('Given an orphaned ask whose adapter settle rejects, When the grace fires, Then the failure is logged expire-failed and nothing throws', async () => {
    // Arrange
    const { sut, adapter, timers, lines } = setup();
    adapter.settle = async () => { throw new Error('chat.update 503'); };
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();

    // Act
    const result = await timers.fire(timers.live().at(-1)).then(() => 'survived', (error) => error.message);
    await tick(10);

    // Assert
    assert.equal(result, 'survived');
    assert.ok(lines.some((l) => l === 'expire-failed key=sid:p error=chat.update 503'));
  });

  it('Given an orphaned ask whose notice rejects, When the grace fires, Then notice-failed is logged and the ask still expires', async () => {
    // Arrange
    const { sut, adapter, timers, lines } = setup();
    adapter.notice = async () => { throw new Error('chat 503'); };
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();

    // Act
    await timers.fire(timers.live().at(-1));
    await tick(10);

    // Assert
    assert.deepEqual(lines.slice(-2), ['notice-failed key=sid:p error=chat 503', 'expired key=sid:p']);
  });

  it('Given a waiter that disconnects, When the same key re-attaches within the grace, Then nothing expires', async () => {
    // Arrange
    const { sut, calls, timers } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();

    // Act
    await sut.ask(lane, oneQuestion, closableWaiter());

    // Assert
    assert.deepEqual(timers.live(), []);
    assert.equal(calls.settle.length, 0);
  });

  it('Given an orphaned ask answered inside the grace then asked afresh, When the grace time comes, Then the first post is not expired and the fresh ask stays open', async () => {
    // Arrange
    const { sut, calls, timers, push } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();
    const grace = timers.live().at(-1);
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'boss' });
    await sut.ask(lane, oneQuestion, waiter());

    // Act
    if (timers.live().includes(grace)) await timers.fire(grace);
    await tick(10);

    // Assert
    await sut.ask(lane, oneQuestion, waiter());
    assert.deepEqual(calls.settle.filter(({ expired }) => expired), []);
    assert.equal(calls.post.length, 2);
  });

  it('Given the same ask posted twice at once, When the first post is answered, Then the second stays open', async () => {
    // Arrange
    const { sut, adapter, calls } = setup();
    const answer = { questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'boss', at: AT };
    adapter.candidates = async function* ({ id }) {
      if (id === 'p1') yield answer;
    };

    // Act
    await Promise.all([sut.ask(lane, oneQuestion, waiter()), sut.ask(lane, oneQuestion, waiter())]);
    await tick(10);

    // Assert
    await sut.ask(lane, oneQuestion, waiter());
    assert.equal(calls.settle.length, 1);
    assert.equal(calls.post.length, 2);
  });

  it('Given an expired ask, When an allowed user answers, Then they get the expired notice and nothing is delivered', async () => {
    // Arrange
    const { sut, calls, timers, push } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();
    await timers.fire(timers.live().at(-1));

    // Act
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'boss' });

    // Assert
    assert.deepEqual(calls.notice, [EXPIRED_NOTICE, EXPIRED_NOTICE]);
    assert.equal(asker.replies.length, 0);
  });

  it('Given an orphaned ask in its grace, When the relay closes, Then the grace timer is cancelled', async () => {
    // Arrange
    const { sut, timers } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();
    const armed = timers.live().length;

    // Act
    sut.close();

    // Assert
    assert.equal(armed, 1);
    assert.deepEqual(timers.live(), []);
  });

  it('Given a closed relay, When a waiter disconnects afterwards, Then nothing is logged and no grace timer is armed', async () => {
    // Arrange
    const { sut, timers, lines } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    sut.close();
    const loggedBefore = lines.length;

    // Act
    asker.close();

    // Assert
    assert.equal(lines.length, loggedBefore);
    assert.deepEqual(timers.live(), []);
  });

  it('Given a closed relay, When a candidate still arrives, Then it is neither delivered nor logged', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const w = waiter();
    await sut.ask(lane, oneQuestion, w);
    sut.close();
    const loggedBefore = lines.length;

    // Act
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Assert
    assert.deepEqual(w.replies, []);
    assert.equal(lines.length, loggedBefore);
  });

  it('Given startHeartbeat, When the interval fires twice, Then the log has two heartbeat lines with the open count', async () => {
    // Arrange
    const { sut, timers, lines } = setup();
    await sut.ask(lane, oneQuestion, waiter());

    // Act
    const stop = sut.startHeartbeat();
    const id = timers.live().at(-1);
    await timers.fire(id);
    await timers.fire(id);
    stop();

    // Assert
    assert.deepEqual(lines.filter((l) => l.startsWith('heartbeat')), ['heartbeat open=1', 'heartbeat open=1']);
    assert.deepEqual(timers.live(), []);
  });

  it('Given a structured candidate addressing a question the ask does not have, When it arrives, Then it is logged invalid-value and nothing is delivered', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const w = waiter();
    await sut.ask(lane, oneQuestion, w);

    // Act
    await push({ questionIndex: 7, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Assert
    assert.deepEqual(w.replies, []);
    assert.ok(lines.includes('invalid-value author=boss key=sid:p'));
    assert.ok(!lines.some((l) => l.startsWith('consume-failed')));
  });

  it('Given a multi-select question, When a selection holding one unknown label arrives, Then it is logged invalid-value and nothing is delivered', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const w = waiter();
    const multi = { key: 'sid:m', kind: 'question', body: { questions: [{ question: 'Which?', options: ['A', 'B'], multiSelect: true }] } };
    await sut.ask(lane, multi, w);

    // Act
    await push({ questionIndex: 0, value: ['A', 'Z'], authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.deepEqual(w.replies, []);
    assert.ok(lines.includes('invalid-value author=u1 key=sid:m'));
  });

  it('Given an adapter whose candidate stream throws, When the ask is posted, Then consume-failed is logged with the key and the error', async () => {
    // Arrange
    const { sut, adapter, lines } = setup();
    adapter.candidates = async function* () { throw new Error('stream down'); };

    // Act
    await sut.ask(lane, oneQuestion, waiter());
    await tick(10);

    // Assert
    assert.deepEqual(lines.filter((l) => l.startsWith('consume-failed')), ['consume-failed key=sid:p error=stream down']);
  });

  it('Given two questions answered by different authors, When the ask settles, Then the log names both authors joined by a comma', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    await sut.ask(lane, twoQuestions, waiter());

    // Act
    await answerBoth(push);

    // Assert
    assert.ok(lines.includes(`deliver key=sid:k author=ann,bob answerAt=${AT}`));
  });

  it('Given two answers arriving with the later time first, When the ask settles, Then the log carries the newest answer time', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    const later = '2026-01-01T00:00:09.000Z';
    await sut.ask(lane, twoQuestions, waiter());

    // Act
    await push({ questionIndex: 0, value: 'A', authorId: 'u1', authorName: 'ann', at: later });
    await push({ questionIndex: 1, value: 'Y', authorId: 'u2', authorName: 'bob', at: AT });

    // Assert
    assert.ok(lines.includes(`deliver key=sid:k author=ann,bob answerAt=${later}`));
  });

  it('Given a settled question, When another allowed user answers it, Then the notice is logged with the key, the author and the text', async () => {
    // Arrange
    const { sut, push, lines } = setup();
    await sut.ask(lane, oneQuestion, waiter());
    await push({ questionIndex: 0, value: 'allow', authorId: 'boss', authorName: 'chief' });

    // Act
    await push({ questionIndex: 0, value: 'deny', authorId: 'u1', authorName: 'ann' });

    // Assert
    assert.ok(lines.includes('notice key=sid:p author=u1 text=already answered by chief'));
  });

  it('Given an open ask, When the same key is asked again, Then the reattach is logged and no second post is made', async () => {
    // Arrange
    const { sut, calls, lines } = setup();
    await sut.ask(lane, oneQuestion, waiter());

    // Act
    await sut.ask(lane, oneQuestion, waiter());

    // Assert
    assert.equal(calls.post.length, 1);
    assert.deepEqual(lines.filter((l) => l.startsWith('reattach')), ['reattach key=sid:p (no second post)']);
  });

  it('Given an ask with two waiters, When one disconnects, Then the ask is not orphaned and no grace timer is armed', async () => {
    // Arrange
    const { sut, timers, lines } = setup();
    const leaving = closableWaiter();
    await sut.ask(lane, oneQuestion, leaving);
    await sut.ask(lane, oneQuestion, closableWaiter());

    // Act
    leaving.close();

    // Assert
    assert.ok(!lines.some((l) => l.startsWith('orphaned')));
    assert.deepEqual(timers.live(), []);
  });

  it('Given an orphaned ask, When the grace is armed, Then it lasts 120 s', async () => {
    // Arrange
    const { sut, timers } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);

    // Act
    asker.close();

    // Assert
    assert.equal(timers.delayOf(timers.live().at(-1)), 120000);
  });

  it('Given an ask orphaned and expired, When the same ask is made again, Then it is posted afresh', async () => {
    // Arrange
    const { sut, calls, timers } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();
    await timers.fire(timers.live().at(-1));
    await tick(10);

    // Act
    await sut.ask(lane, oneQuestion, waiter());

    // Assert
    assert.equal(calls.post.length, 2);
  });

  it('Given startHeartbeat without a period, When it is armed, Then it repeats every 60 s', async () => {
    // Arrange
    const { sut, timers } = setup();

    // Act
    sut.startHeartbeat();

    // Assert
    assert.equal(timers.delayOf(timers.live().at(-1)), 60000);
  });

  it('Given startHeartbeat with a period in seconds, When it is armed, Then it repeats every that many milliseconds', async () => {
    // Arrange
    const { sut, timers } = setup();

    // Act
    sut.startHeartbeat(5);

    // Assert
    assert.equal(timers.delayOf(timers.live().at(-1)), 5000);
  });

  it('Given a relay with an open ask, When it closes, Then a later heartbeat counts no open ask', async () => {
    // Arrange
    const { sut, timers, lines } = setup();
    await sut.ask(lane, oneQuestion, waiter());
    sut.startHeartbeat();
    sut.close();

    // Act
    await timers.fire(timers.live().at(-1));

    // Assert
    assert.deepEqual(lines.filter((l) => l.startsWith('heartbeat')), ['heartbeat open=0']);
  });

  it('Given no ask on a lane, When asked if idle, Then it is', () => {
    // Arrange
    const { sut } = setup();

    // Act
    const result = sut.isIdle('a');

    // Assert
    assert.equal(result, true);
  });

  it('Given an open ask on lane a, When asked, Then a is busy and lane b is idle', async () => {
    // Arrange
    const { sut } = setup();
    await sut.ask(lane, oneQuestion, waiter());

    // Act
    const result = [sut.isIdle('a'), sut.isIdle('b')];

    // Assert
    assert.deepEqual(result, [false, true]);
  });

  it('Given an ask that settles, When asked after, Then the lane is idle again', async () => {
    // Arrange
    const { sut, push } = setup();
    await sut.ask(lane, oneQuestion, waiter());
    await push({ questionIndex: 0, value: 'allow', authorId: 'u1', authorName: 'ann' });

    // Act
    const result = sut.isIdle('a');

    // Assert
    assert.equal(result, true);
  });

  it('Given an ask still being posted, When asked, Then its lane is busy until the post settles either way', async () => {
    // Arrange
    const { sut, adapter } = setup();
    let failPost;
    adapter.post = () => new Promise((_resolve, reject) => { failPost = reject; });
    const asking = sut.ask(lane, oneQuestion, waiter());

    // Act
    const during = sut.isIdle('a');
    failPost(new Error('refused'));
    await assert.rejects(asking);
    const after = sut.isIdle('a');

    // Assert
    assert.deepEqual([during, after], [false, true]);
  });

  it('Given an ask whose only waiter left, When asked before the grace ends, Then the lane is busy', async () => {
    // Arrange
    const { sut } = setup();
    const asker = closableWaiter();
    await sut.ask(lane, oneQuestion, asker);
    asker.close();

    // Act
    const result = sut.isIdle('a');

    // Assert
    assert.equal(result, false);
  });
});
