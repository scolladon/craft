import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LATE_ANSWER_WINDOW_S, createSubscribers } from '../../../src/relay/adapters/routing.js';

const WINDOW_MS = LATE_ANSWER_WINDOW_S * 1000;
const onThread = (thread) => (postRef) => postRef === thread;
const entry = (id, text = 'hi') => ({ id, candidate: { text, authorId: 'U-1', authorName: '<@U-1>', at: 't' } });

const build = () => {
  const clock = { ms: 0 };
  const logs = [];
  const sut = createSubscribers({ name: 'slack', now: () => clock.ms, log: (line) => logs.push(line) });
  return { sut, clock, logs };
};

describe('createSubscribers late window', () => {
  it('Given a settled ask, When exactly the window has elapsed, Then it still listens', () => {
    // Arrange
    const { sut, clock } = build();
    const subscriber = sut.add('t1', 1);
    sut.settle(onThread('t1'));
    clock.ms = WINDOW_MS;

    // Act
    sut.offerTo(onThread('t1'), 'late');

    // Assert
    assert.deepEqual(subscriber.queue, ['late']);
    assert.equal(subscriber.ended, undefined);
  });

  it('Given a settled ask, When the window is exceeded, Then it ends, wakes and no longer listens', () => {
    // Arrange
    const { sut, clock } = build();
    const subscriber = sut.add('t1', 1);
    let woken = 0;
    subscriber.wake = () => { woken += 1; };
    sut.settle(onThread('t1'));
    clock.ms = WINDOW_MS + 1;

    // Act
    sut.offerTo(onThread('t1'), 'late');

    // Assert
    assert.deepEqual(subscriber.queue, []);
    assert.equal(subscriber.ended, true);
    assert.equal(woken, 1);
  });
});

describe('createSubscribers routeText', () => {
  it('Given a message after the post, When routed, Then the post knows the newest id', () => {
    // Arrange
    const { sut } = build();
    const subscriber = sut.add('t1', 5);

    // Act
    sut.routeText(onThread('t1'), entry(9));
    sut.routeText(onThread('t1'), entry(7));

    // Assert
    assert.equal(subscriber.lastId, 9);
  });

  it('Given two threads, When text is routed to one, Then only that thread hears it', () => {
    // Arrange
    const { sut } = build();
    const mine = sut.add('t1', 1);
    const other = sut.add('t2', 1);

    // Act
    sut.routeText(onThread('t1'), entry(3));

    // Assert
    assert.equal(mine.queue.length, 1);
    assert.deepEqual(other.queue, []);
  });

  it('Given a message that precedes the post or equals its id, When routed, Then nothing is offered', () => {
    // Arrange
    const { sut } = build();
    const subscriber = sut.add('t1', 5);

    // Act
    sut.routeText(onThread('t1'), entry(5));
    sut.routeText(onThread('t1'), entry(4));

    // Assert
    assert.deepEqual(subscriber.queue, []);
    assert.equal(subscriber.seen.size, 0);
  });

  it('Given the same message delivered twice, When routed, Then it counts once', () => {
    // Arrange
    const { sut } = build();
    const subscriber = sut.add('t1', 1);

    // Act
    sut.routeText(onThread('t1'), entry(3));
    sut.routeText(onThread('t1'), entry(3));

    // Assert
    assert.equal(subscriber.queue.length, 1);
  });

  it('Given two open asks where only the older precedes the message, When routed, Then the newest hears it unroutable', () => {
    // Arrange
    const { sut } = build();
    sut.add('t1', 1);
    const newest = sut.add('t1', 10);

    // Act
    sut.routeText(onThread('t1'), entry(5));

    // Assert
    assert.deepEqual(newest.queue, [{ unroutable: true, authorId: 'U-1', authorName: '<@U-1>', at: 't' }]);
  });

  it('Given no ask on the thread, When routed, Then the text is logged as ignored', () => {
    // Arrange
    const { sut, logs } = build();

    // Act
    sut.routeText(onThread('t1'), entry(5));

    // Assert
    assert.deepEqual(logs, ['slack text ignored author=U-1 (no ask)']);
  });
});

describe('createSubscribers lifecycle', () => {
  it('Given offerTo with a predicate, When only one post matches, Then only it receives', () => {
    // Arrange
    const { sut } = build();
    const match = sut.add('t1', 1);
    const other = sut.add('t2', 1);

    // Act
    sut.offerTo(onThread('t1'), 'x');

    // Assert
    assert.deepEqual(match.queue, ['x']);
    assert.deepEqual(other.queue, []);
  });

  it('Given a removed subscriber, When offered to, Then it receives nothing', () => {
    // Arrange
    const { sut } = build();
    const subscriber = sut.add('t1', 1);

    // Act
    sut.remove(subscriber);
    sut.offerTo(onThread('t1'), 'x');

    // Assert
    assert.deepEqual(subscriber.queue, []);
  });

  it('Given subscribers, When all are woken, Then each wake runs', () => {
    // Arrange
    const { sut } = build();
    const woken = [];
    for (const name of ['a', 'b']) sut.add(name, 1).wake = () => woken.push(name);

    // Act
    sut.wakeAll();

    // Assert
    assert.deepEqual(woken, ['a', 'b']);
  });
});
