import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createSlackAdapter } from '../../../src/relay/adapters/slack.js';
import { LATE_ANSWER_WINDOW_S } from '../../../src/relay/adapters/routing.js';
import { startFakeSlack } from '../helpers/fake-slack.js';
import { UNROUTABLE_NOTICE } from '../../../src/relay/core.js';
import { createRelay } from '../../../src/relay/relay.js';

const BOT_TOKEN = 'xoxb-fake-bot-token';
const APP_TOKEN = 'xapp-fake-app-token';
const CONFIG = { botToken: BOT_TOKEN, appToken: APP_TOKEN, projects: { craft: 'C1' }, allowList: ['U-1'] };
const LANE = { id: 'a', project: 'craft', task: 'task one' };
const LANES = new Map([[LANE.id, LANE]]);
const ASK = { kind: 'question', body: { questions: [{ question: 'Pick?', multiSelect: false, options: ['A', 'B'] }] } };
const WAIT_MS = 2000;
const POLL_MS = 5;

const waitFor = async (predicate) => {
  const deadline = Date.now() + WAIT_MS;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

const within = (promise) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('no candidate yielded in time')), WAIT_MS))]);

const callsOf = (fake, method) => fake.calls.filter((call) => call.method === method);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The socket may still be connecting: an unreadable-type envelope is offered until one is acked.
const connected = (fake) =>
  waitFor(() => {
    fake.sendEnvelope({ type: 'probe', envelope_id: 'env-probe' });
    return fake.acks.length > 0;
  });

describe('slack adapter', () => {
  let fake;
  let logs;
  let sut;

  beforeEach(async () => {
    fake = await startFakeSlack();
    logs = [];
    sut = createSlackAdapter({ config: CONFIG, lanes: LANES, log: (line) => logs.push(line), apiBase: fake.apiBase, reconnectDelayMs: 10 });
    await sut.start();
  });

  afterEach(async () => {
    await sut.stop();
    await fake.close();
    for (const line of logs) assert.equal(line.includes(BOT_TOKEN) || line.includes(APP_TOKEN), false);
  });

  it('Given two asks on one lane, When posted, Then one thread root is created and both asks are thread replies to it, with the bot token, never the app token', async () => {
    // Act
    const first = await sut.post(LANE, ASK);
    const second = await sut.post(LANE, ASK);

    // Assert
    const posts = callsOf(fake, 'chat.postMessage');
    assert.equal(posts.length, 3);
    assert.equal(posts[0].form.thread_ts, undefined);
    assert.equal(posts[1].form.thread_ts, first.rootTs);
    assert.equal(posts[2].form.thread_ts, first.rootTs);
    assert.equal(second.rootTs, first.rootTs);
    assert.equal(posts[1].form.channel, 'C1');
    assert.ok(Array.isArray(JSON.parse(posts[1].form.blocks)));
    for (const post of posts) assert.equal(post.authorization, `Bearer ${BOT_TOKEN}`);
    assert.equal(callsOf(fake, 'apps.connections.open')[0].authorization, `Bearer ${APP_TOKEN}`);
    assert.equal(sut.botId, 'U-BOT');
  });

  const subscribe = async (postRef) => {
    const stream = sut.candidates(postRef, postRef.at);
    const first = stream.next();
    await waitFor(() => callsOf(fake, 'conversations.replies').length > 0);
    return { stream, first };
  };

  const buttonEnvelope = (postTs, value = 'B') => ({
    type: 'interactive',
    envelope_id: 'env-button',
    payload: { actions: [{ action_id: 'q0.opt1', value, action_ts: '1700000500.000100' }], container: { message_ts: postTs }, user: { id: 'U-1' } },
  });

  const replyEnvelope = (envelopeId, rootTs, ts, user, text = 'free text') => ({
    type: 'events_api',
    envelope_id: envelopeId,
    payload: { event: { type: 'message', user, text, ts, thread_ts: rootTs } },
  });

  it('Given an interactive button envelope for the post, When it arrives, Then the candidate is yielded and the envelope is acked', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);

    // Act
    fake.sendEnvelope(buttonEnvelope(postRef.ts));
    const result = await within(first);

    // Assert
    assert.equal(result.value.value, 'B');
    assert.equal(result.value.questionIndex, 0);
    assert.equal(result.value.authorId, 'U-1');
    await waitFor(() => fake.acks.length > 0);
    assert.deepEqual(fake.acks[0], { envelope_id: 'env-button' });
  });

  it('Given a thread reply from a user, When it arrives, Then a text candidate is yielded', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);

    // Act
    fake.sendEnvelope(replyEnvelope('env-reply', postRef.rootTs, '1700000600.000100', 'U-1'));
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'free text');
    assert.equal(result.value.authorName, '<@U-1>');
  });

  it('Given a thread reply from the bot, When it arrives, Then nothing is yielded but the envelope is acked', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);

    // Act
    fake.sendEnvelope(replyEnvelope('env-bot', postRef.rootTs, '1700000600.000100', 'U-BOT'));
    fake.sendEnvelope(replyEnvelope('env-user', postRef.rootTs, '1700000700.000100', 'U-1', 'real'));
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'real');
    await waitFor(() => fake.acks.length === 2);
    assert.deepEqual(fake.acks.map((ack) => ack.envelope_id), ['env-bot', 'env-user']);
  });

  it('Given a reply seeded in the thread before the subscription, When candidates starts, Then it is yielded once even if the same ts arrives live', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    fake.seedReplies([
      { ts: postRef.ts, user: 'U-BOT', text: 'the ask itself', bot_id: 'B1' },
      { ts: '1700000300.000100', user: 'U-1', text: 'early', thread_ts: postRef.rootTs },
      { ts: '1700000310.000100', user: 'U-BOT', text: 'bot chatter', thread_ts: postRef.rootTs },
    ]);

    // Act
    const { stream, first } = await subscribe(postRef);
    const early = await within(first);
    fake.sendEnvelope(replyEnvelope('env-dup', postRef.rootTs, '1700000300.000100', 'U-1', 'early'));
    fake.sendEnvelope(replyEnvelope('env-new', postRef.rootTs, '1700000400.000100', 'U-1', 'later'));
    const result = await within(stream.next());

    // Assert
    assert.equal(early.value.text, 'early');
    assert.equal(result.value.text, 'later');
  });

  it('Given a live subscription, When the fake sends disconnect and the socket drops, Then the adapter reopens a connection and yields a reply posted while it was down', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);

    // Act
    fake.sendEnvelope({ type: 'disconnect', reason: 'refresh_requested' });
    fake.dropSocket();
    fake.seedReplies([{ ts: '1700000800.000100', user: 'U-1', text: 'while down', thread_ts: postRef.rootTs }]);
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'while down');
    assert.equal(callsOf(fake, 'apps.connections.open').length, 2);
    assert.ok(logs.some((line) => line.startsWith('slack reconnect reason=')));
  });

  const logLines = (prefix) => logs.filter((line) => line.startsWith(prefix));

  it('Given a frame that is not JSON, When it arrives, Then it is logged as unreadable and a later reply is still yielded', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);

    // Act
    fake.sendText('not json');
    fake.sendEnvelope(replyEnvelope('env-after', postRef.rootTs, '1700000600.000100', 'U-1', 'still here'));
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'still here');
    assert.equal(logLines('slack envelope unreadable error=').length, 1);
  });

  it('Given an interactive envelope with no container, When it arrives, Then it is acked, logged as unreadable and a later reply is still yielded', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);
    const odd = { type: 'interactive', envelope_id: 'env-odd', payload: { actions: [{ action_id: 'q0.opt1', value: 'B', action_ts: '1700000500.000100' }], user: { id: 'U-1' } } };

    // Act
    fake.sendEnvelope(odd);
    fake.sendEnvelope(replyEnvelope('env-after', postRef.rootTs, '1700000600.000100', 'U-1', 'still here'));
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'still here');
    assert.equal(logLines('slack envelope unreadable error=').length, 1);
    await waitFor(() => fake.acks.length === 2);
    assert.deepEqual(fake.acks.map((ack) => ack.envelope_id), ['env-odd', 'env-after']);
  });

  it('Given a thread reply on a thread no ask listens to, When it arrives, Then it is logged as ignored with its author', async () => {
    // Arrange
    const envelope = replyEnvelope('env-nobody', '1700000999.000000', '1700000999.000100', 'U-1');

    // Act: the socket may still be connecting, so the envelope is offered until one is acked.
    await waitFor(() => {
      fake.sendEnvelope(envelope);
      return fake.acks.length > 0;
    });
    await waitFor(() => logLines('slack text ignored').length > 0);

    // Assert
    assert.equal(logLines('slack text ignored')[0], 'slack text ignored author=U-1 (no ask)');
  });

  it('Given a settled ask, When settled, Then chat.update rewrites the ask message with who answered what', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);

    // Act
    await sut.settle(postRef, { answered: [{ authorName: '<@U-1>', value: 'B' }] });

    // Assert
    const [update] = callsOf(fake, 'chat.update');
    assert.equal(update.form.ts, postRef.ts);
    assert.equal(update.form.channel, 'C1');
    assert.ok(update.form.text.includes('answered by <@U-1>: B'));
    assert.ok(Array.isArray(JSON.parse(update.form.blocks)));
  });

  it('Given an ask on a lane absent from the start-time map, When it settles, Then chat.update carries that lane\'s title', async () => {
    // Arrange
    const postRef = await sut.post({ id: 'p_0123456789abcdef', project: 'craft', task: 'job-x' }, ASK);

    // Act
    await sut.settle(postRef, { answered: [{ authorName: '<@U-1>', value: 'B' }] });

    // Assert
    const [update] = callsOf(fake, 'chat.update');
    assert.ok(update.form.text.startsWith('craft · job-x: '));
  });

  it('Given a forgotten lane, When it posts again, Then a new thread root is opened', async () => {
    // Arrange
    await sut.post(LANE, ASK);

    // Act
    sut.forget(LANE.id);
    await sut.post(LANE, ASK);

    // Assert
    const roots = callsOf(fake, 'chat.postMessage').filter((call) => call.form.thread_ts === undefined);
    assert.equal(roots.length, 2);
  });

  it('Given the default config, When an ask is posted, Then its text starts with <!here>', async () => {
    // Act
    await sut.post(LANE, ASK);

    // Assert
    const ask = callsOf(fake, 'chat.postMessage').at(-1);
    assert.ok(ask.form.text.startsWith('<!here> '));
  });

  it('Given a notice, When sent, Then it is a thread reply under the root', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);

    // Act
    await sut.notice(postRef, 'heads up');

    // Assert
    const last = callsOf(fake, 'chat.postMessage').at(-1);
    assert.equal(last.form.text, 'heads up');
    assert.equal(last.form.thread_ts, postRef.rootTs);
    assert.equal(last.form.blocks, undefined);
  });

  const ANSWERED = { answered: [{ authorName: '<@U-1>', value: 'A' }] };
  const repliesCount = () => callsOf(fake, 'conversations.replies').length;
  const noticesSent = () => callsOf(fake, 'chat.postMessage').map((call) => call.form.text).filter((text) => text === UNROUTABLE_NOTICE);

  const unroutable = (ts) => ({ unroutable: true, authorId: 'U-1', authorName: '<@U-1>', at: new Date(Number(ts) * 1000).toISOString() });

  const openAsk = async (ask) => {
    const postRef = await sut.post(LANE, ask);
    const before = repliesCount();
    const received = [];
    const pump = async () => {
      for await (const candidate of sut.candidates(postRef, postRef.at)) received.push(candidate);
    };
    pump().catch((error) => received.push(error));
    await waitFor(() => repliesCount() > before);
    return { postRef, received };
  };

  const sendText = async (rootTs, text, ts = '1700000600.000100') => {
    const acked = fake.acks.length;
    fake.sendEnvelope(replyEnvelope('env-text', rootTs, ts, 'U-1', text));
    await waitFor(() => fake.acks.length > acked);
  };

  it('Given two open questions, When an allowed author types 1, Then the newest ask gets an unroutable candidate and the adapter posts nothing itself', async () => {
    // Arrange
    const older = await openAsk(ASK);
    const newest = await openAsk(ASK);

    // Act
    await sendText(older.postRef.rootTs, '1');

    // Assert
    await waitFor(() => newest.received.length > 0);
    assert.deepEqual([older.received, newest.received], [[], [unroutable('1700000600.000100')]]);
    assert.equal(noticesSent().length, 0);
  });

  it('Given an open question and a newer settled ask, When text arrives, Then it is routed to the open question', async () => {
    // Arrange
    const question = await openAsk(ASK);
    const newer = await openAsk(ASK);
    await sut.settle(newer.postRef, ANSWERED);

    // Act
    await sendText(question.postRef.rootTs, 'B because');

    // Assert
    await waitFor(() => question.received.length === 1);
    assert.equal(question.received[0].text, 'B because');
    assert.deepEqual(newer.received, []);
  });

  it('Given only a settled ask on the thread, When text arrives within the late window, Then it reaches that ask so its author can be told', async () => {
    // Arrange
    const settled = await openAsk(ASK);
    await sut.settle(settled.postRef, ANSWERED);

    // Act
    await sendText(settled.postRef.rootTs, 'too late');

    // Assert
    await waitFor(() => settled.received.length === 1);
    assert.equal(settled.received[0].text, 'too late');
  });

  it('Given a history read that fails once right after posting, When a reply arrives, Then the ask still hears it', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    fake.failHistory(1);
    const asked = sut.candidates(postRef, postRef.at);
    const pending = asked.next();
    pending.catch(() => {});
    await waitFor(() => logs.some((line) => line.startsWith('slack catch-up failed')));

    // Act
    await sendText(postRef.rootTs, 'B');
    const result = await within(pending);

    // Assert
    assert.equal(result.value.text, 'B');
  });

  it('Given two open asks, When text typed while the socket was down is caught up, Then the newest gets one unroutable candidate', async () => {
    // Arrange
    const question = await openAsk(ASK);
    const newest = await openAsk(ASK);
    fake.seedReplies([{ ts: '1700000800.000100', user: 'U-1', text: '1', thread_ts: question.postRef.rootTs }]);
    const before = repliesCount();

    // Act
    fake.dropSocket();
    await waitFor(() => repliesCount() >= before + 2);

    // Assert
    await waitFor(() => newest.received.length > 0);
    assert.deepEqual([question.received, newest.received], [[], [unroutable('1700000800.000100')]]);
  });

  it('Given 30 settled subscribers, When the socket reconnects, Then no catch-up call is made for them', async () => {
    // Arrange
    for (let index = 0; index < 30; index++) await sut.settle((await openAsk(ASK)).postRef, ANSWERED);
    const before = repliesCount();
    const connections = callsOf(fake, 'apps.connections.open').length;

    // Act
    fake.dropSocket();
    await waitFor(() => callsOf(fake, 'apps.connections.open').length > connections);
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Assert
    assert.equal(repliesCount(), before);
  });

  it('Given a settled post within the late window, When its button is pressed, Then the press still reaches its ask', async () => {
    // Arrange
    const settled = await openAsk(ASK);
    await sut.settle(settled.postRef, ANSWERED);

    // Act
    fake.sendEnvelope(buttonEnvelope(settled.postRef.ts));

    // Assert
    await waitFor(() => settled.received.length === 1);
    assert.equal(settled.received[0].value, 'B');
  });

  it('Given a post settled longer ago than the late window, When its button is pressed, Then its candidates have ended and nothing is yielded', async () => {
    // Arrange
    let clock = 0;
    const late = createSlackAdapter({ config: CONFIG, lanes: LANES, log: () => {}, apiBase: fake.apiBase, now: () => clock });
    await late.start();
    const postRef = await late.post(LANE, ASK);
    const pending = late.candidates(postRef, postRef.at).next();
    await waitFor(() => repliesCount() > 0);
    await late.settle(postRef, ANSWERED);
    clock = LATE_ANSWER_WINDOW_S * 1000 + 1;

    // Act
    await new Promise((resolve) => setTimeout(resolve, 50));
    fake.sendEnvelope(buttonEnvelope(postRef.ts));
    const result = await within(pending);
    await late.stop();

    // Assert
    assert.deepEqual(result, { value: undefined, done: true });
  });

  it('Given a disconnect envelope alone, When it arrives, Then the old socket is closed, one new connection is opened and the loss is logged once as a disconnect', async () => {
    // Arrange
    await connected(fake);
    const connections = callsOf(fake, 'apps.connections.open').length;

    // Act
    fake.sendEnvelope({ type: 'disconnect', reason: 'refresh_requested' });
    await waitFor(() => callsOf(fake, 'apps.connections.open').length > connections);
    await waitFor(() => fake.closes.length > 0);
    await pause(100);

    // Assert
    assert.deepEqual(logLines('slack reconnect reason='), ['slack reconnect reason=disconnect retry-in-ms=10']);
    assert.equal(callsOf(fake, 'apps.connections.open').length, connections + 1);
    assert.equal(fake.closes.length, 1);
  });

  it('Given an open ask and a reply on another thread, When both it and a reply on the ask thread arrive, Then only the second is yielded and the first is logged as ignored', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);
    await connected(fake);

    // Act
    fake.sendEnvelope(replyEnvelope('env-elsewhere', '1700000999.000000', '1700000999.000100', 'U-1', 'elsewhere'));
    fake.sendEnvelope(replyEnvelope('env-here', postRef.rootTs, '1700000999.000200', 'U-1', 'here'));
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'here');
    assert.deepEqual(logLines('slack text ignored'), ['slack text ignored author=U-1 (no ask)']);
  });

  it('Given two open asks, When the button of the older one is pressed, Then only the older one hears it', async () => {
    // Arrange
    const older = await openAsk(ASK);
    const newest = await openAsk(ASK);

    // Act
    fake.sendEnvelope(buttonEnvelope(older.postRef.ts));
    await waitFor(() => older.received.length === 1);
    await pause(50);

    // Assert
    assert.deepEqual(newest.received, []);
  });

  it('Given a caller-supplied start time, When the catch-up reads the thread, Then it asks for the ask thread from that time in epoch seconds', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);

    // Act
    sut.candidates(postRef, '2023-11-14T22:13:20.000Z').next();
    await waitFor(() => repliesCount() > 0);

    // Assert
    assert.deepEqual(callsOf(fake, 'conversations.replies')[0].form, { channel: 'C1', ts: postRef.rootTs, oldest: '1700000000' });
  });

  // The older ask is open on the thread; the newer one is subscribed after the history is seeded.
  const catchUpOfNewestAsk = async (historyOf) => {
    const older = await openAsk(ASK);
    const newestRef = await sut.post(LANE, ASK);
    fake.seedReplies(historyOf(older.postRef, newestRef));
    const before = repliesCount();
    const received = [];
    (async () => {
      for await (const candidate of sut.candidates(newestRef, newestRef.at)) received.push(candidate);
    })();
    await waitFor(() => repliesCount() > before);
    await pause(50);
    return received;
  };

  it('Given a human message stamped exactly like the newest ask, When its catch-up runs, Then that message is not taken as an answer', async () => {
    // Act
    const received = await catchUpOfNewestAsk((older, newest) => [{ ts: newest.ts, user: 'U-1', text: 'same stamp', thread_ts: newest.rootTs }]);

    // Assert
    assert.deepEqual(received, []);
  });

  it('Given a human message older than the newest ask, When its catch-up runs, Then that message is not taken as an answer', async () => {
    // Act
    const received = await catchUpOfNewestAsk((older, newest) => [{ ts: older.ts.replace(/000$/, '500'), user: 'U-1', text: 'before it', thread_ts: newest.rootTs }]);

    // Assert
    assert.deepEqual(received, []);
  });

  it('Given bot chatter before a human reply in the thread history, When the catch-up runs, Then the reply is yielded and no catch-up failure is logged', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    fake.seedReplies([
      { ts: '1700000310.000100', user: 'U-BOT', text: 'bot chatter', thread_ts: postRef.rootTs },
      { ts: '1700000320.000100', user: 'U-1', text: 'after the bot', thread_ts: postRef.rootTs },
    ]);

    // Act
    const { first } = await subscribe(postRef);
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'after the bot');
    assert.deepEqual(logLines('slack catch-up failed'), []);
  });

  it('Given an ask whose candidates ended, When the socket reconnects, Then only the asks still listening are caught up again', async () => {
    // Arrange
    const ended = await sut.post(LANE, ASK);
    const { stream, first } = await subscribe(ended);
    fake.sendEnvelope(buttonEnvelope(ended.ts));
    await within(first);
    await stream.return();
    await openAsk(ASK);
    const before = repliesCount();

    // Act
    fake.dropSocket();
    await waitFor(() => repliesCount() > before);
    await pause(50);

    // Assert
    assert.equal(repliesCount(), before + 1);
  });

  // A relay over the adapter, recording the ref of each post it makes.
  const relayOverAdapter = () => {
    const postRefs = [];
    const relayLog = [];
    const post = async (...args) => {
      const postRef = await sut.post(...args);
      postRefs.push(postRef);
      return postRef;
    };
    const relay = createRelay({ adapter: { ...sut, post }, authority: { allowList: ['U-1'] }, log: (line) => relayLog.push(line) });
    return { relay, postRefs, relayLog };
  };

  const relayWithTwoAsks = async () => {
    const { relay, postRefs, relayLog } = relayOverAdapter();
    const replies = [];
    for (const key of ['k1', 'k2']) await relay.ask(LANE, { key, ...ASK }, { deliver: (reply) => replies.push(reply), onClose: () => {} });
    await waitFor(() => repliesCount() > 1);
    return { rootTs: postRefs[0].rootTs, replies, relayLog };
  };

  it('Given a relay with two asks open, When an allowed author types text, Then exactly one notice is posted and no answer is taken', async () => {
    // Arrange
    const { rootTs, replies } = await relayWithTwoAsks();

    // Act
    await sendText(rootTs, '1');

    // Assert
    await waitFor(() => noticesSent().length > 0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(noticesSent().length, 1);
    assert.deepEqual(replies, []);
  });

  it('Given a relay with two asks open, When an unlisted author types text, Then no notice is posted', async () => {
    // Arrange
    const { rootTs, relayLog } = await relayWithTwoAsks();

    // Act
    fake.sendEnvelope(replyEnvelope('env-stranger', rootTs, '1700000600.000100', 'U-STRANGER', '1'));

    // Assert
    await waitFor(() => relayLog.some((line) => line.startsWith('ignored author=U-STRANGER')));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(noticesSent().length, 0);
  });

  it('Given a relay over the adapter and an answered ask, When another allowed user presses its button, Then the already answered notice is posted', async () => {
    // Arrange
    const { relay, postRefs } = relayOverAdapter();
    await relay.ask(LANE, { key: 'k', ...ASK }, { deliver: () => {}, onClose: () => {} });
    await waitFor(() => repliesCount() > 0);
    const [{ ts }] = postRefs;
    fake.sendEnvelope(buttonEnvelope(ts));
    await waitFor(() => callsOf(fake, 'chat.update').length === 1);

    // Act
    fake.sendEnvelope(buttonEnvelope(ts, 'A'));

    // Assert
    await waitFor(() => callsOf(fake, 'chat.postMessage').some((call) => call.form.text === 'already answered by <@U-1>'));
  });
});

describe('slack adapter reconnection backoff', () => {
  const MAX_DELAY_MS = 40;
  let fake;
  let logs;
  let sut;

  beforeEach(async () => {
    fake = await startFakeSlack();
    logs = [];
    sut = createSlackAdapter({ config: CONFIG, lanes: LANES, log: (line) => logs.push(line), apiBase: fake.apiBase, reconnectDelayMs: 10, maxReconnectDelayMs: MAX_DELAY_MS });
    await sut.start();
  });

  afterEach(async () => {
    await sut.stop();
    await fake.close();
  });

  const logLines = (prefix) => logs.filter((line) => line.startsWith(prefix));
  const subscribe = async (postRef) => {
    const stream = sut.candidates(postRef, postRef.at);
    const first = stream.next();
    await waitFor(() => callsOf(fake, 'conversations.replies').length > 0);
    return { stream, first };
  };


  it('Given a reconnection that fails three times, When the socket drops, Then each retry waits twice as long up to the cap and a reply posted meanwhile is still yielded', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const { first } = await subscribe(postRef);
    fake.seedReplies([{ ts: '1700000800.000100', user: 'U-1', text: 'after the outage', thread_ts: postRef.rootTs }]);
    fake.failConnectionsOpen(3);

    // Act
    fake.dropSocket();
    const result = await within(first);

    // Assert
    assert.equal(result.value.text, 'after the outage');
    assert.deepEqual(logLines('slack reconnect reason='), ['slack reconnect reason=close retry-in-ms=10']);
    assert.deepEqual(logLines('slack reconnect failed ').map((line) => line.split('retry-in-ms=')[1]), ['20', '40', '40']);
  });

  it('Given a connection recovered after a failed retry, When the socket drops again, Then the first retry waits the base delay again', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    await subscribe(postRef);
    const catchUps = () => callsOf(fake, 'conversations.replies').length;
    const beforeOutage = catchUps();
    fake.failConnectionsOpen(1);
    fake.dropSocket();
    await waitFor(() => catchUps() > beforeOutage);

    // Act
    fake.dropSocket();
    await waitFor(() => logLines('slack reconnect reason=').length === 2);

    // Assert
    assert.equal(logLines('slack reconnect reason=')[1], 'slack reconnect reason=close retry-in-ms=10');
  });
});

describe('slack adapter channels', () => {
  const ONE = { id: 'a', project: 'other', task: 'one' };
  const TWO = { id: 'b', project: 'other', task: 'two' };
  const LANES_OF_OTHER = new Map([ONE, TWO].map((lane) => [lane.id, lane]));
  let fake;
  let sut;

  beforeEach(async () => {
    fake = await startFakeSlack();
    sut = createSlackAdapter({ config: CONFIG, lanes: LANES_OF_OTHER, log: () => {}, apiBase: fake.apiBase });
    await sut.start();
  });

  afterEach(async () => {
    await sut.stop();
    await fake.close();
  });

  it('Given a project with no channel, When the adapter starts, Then none is created before the first ask', () => {
    // Assert
    assert.equal(callsOf(fake, 'conversations.create').length, 0);
  });

  it('Given two lanes of one new project, When both ask at once, Then they share one new channel with a thread each', async () => {
    // Act
    const [first, second] = await Promise.all([sut.post(ONE, ASK), sut.post(TWO, ASK)]);

    // Assert
    assert.equal(callsOf(fake, 'conversations.create').length, 1);
    assert.equal(first.channel, 'C-other');
    assert.equal(second.channel, 'C-other');
    assert.notEqual(first.rootTs, second.rootTs);
    for (const post of callsOf(fake, 'chat.postMessage')) assert.equal(post.form.channel, 'C-other');
  });

  it('Given one lane, When it asks twice at once, Then both asks share one thread', async () => {
    // Act
    const [first, second] = await Promise.all([sut.post(ONE, ASK), sut.post(ONE, ASK)]);

    // Assert
    assert.equal(first.rootTs, second.rootTs);
  });

});

describe('slack adapter refusals', () => {
  it('Given a lane whose project cannot name a channel, When started, Then it refuses', async () => {
    // Arrange
    const fake = await startFakeSlack();
    const lanes = new Map([['b', { id: 'b', project: 'My.App', task: 't' }]]);
    const sut = createSlackAdapter({ config: CONFIG, lanes, log: () => {}, apiBase: fake.apiBase });

    try {
      // Act
      const result = sut.start();

      // Assert
      await assert.rejects(result, /slack lane b: project My.App cannot name a Slack channel/);
    } finally {
      await sut.stop();
      await fake.close();
    }
  });

  it('Given Slack answering not ok, When started, Then the error names the method and reason and never a token', async () => {
    // Arrange
    const fetchImpl = async () => ({ json: async () => ({ ok: false, error: 'invalid_auth' }) });
    const sut = createSlackAdapter({ config: CONFIG, lanes: LANES, log: () => {}, fetchImpl });

    // Act
    const result = await sut.start().catch((error) => error);

    // Assert
    assert.equal(result.message, 'slack auth.test failed: invalid_auth');
  });
});

describe('slack adapter stop', () => {
  const RETRY_MS = 300;
  let fake;
  let logs;
  let sut;

  beforeEach(async () => {
    fake = await startFakeSlack();
    logs = [];
    sut = createSlackAdapter({ config: CONFIG, lanes: LANES, log: (line) => logs.push(line), apiBase: fake.apiBase, reconnectDelayMs: RETRY_MS });
    await sut.start();
  });

  afterEach(async () => {
    await sut.stop();
    await fake.close();
  });

  it('Given a stopped adapter, When its socket closes, Then it does not reconnect', async () => {
    // Arrange
    await connected(fake);
    const connections = callsOf(fake, 'apps.connections.open').length;

    // Act
    await sut.stop();
    await waitFor(() => fake.closes.length > 0);
    await pause(100);

    // Assert
    assert.deepEqual(logs, []);
    assert.equal(callsOf(fake, 'apps.connections.open').length, connections);
  });

  it('Given a reconnection waiting to retry, When the adapter stops, Then the retry never happens', async () => {
    // Arrange
    await connected(fake);
    const connections = callsOf(fake, 'apps.connections.open').length;
    fake.dropSocket();
    await waitFor(() => logs.length > 0);

    // Act
    await sut.stop();
    await pause(RETRY_MS + 100);

    // Assert
    assert.equal(callsOf(fake, 'apps.connections.open').length, connections);
  });

  it('Given a candidates stream waiting for an answer, When the adapter stops, Then the stream ends', async () => {
    // Arrange
    const postRef = await sut.post(LANE, ASK);
    const pending = sut.candidates(postRef, postRef.at).next();
    await waitFor(() => callsOf(fake, 'conversations.replies').length > 0);

    // Act
    await sut.stop();
    const result = await within(pending);

    // Assert
    assert.deepEqual(result, { value: undefined, done: true });
  });
});

describe('slack adapter requests', () => {
  const recording = () => {
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options });
      return { json: async () => ({ ok: false, error: 'invalid_auth' }) };
    };
    return { requests, fetchImpl };
  };

  it('Given no API base, When started, Then the Slack Web API is called with a form-encoded POST carrying the bot token', async () => {
    // Arrange
    const { requests, fetchImpl } = recording();
    const sut = createSlackAdapter({ config: CONFIG, lanes: LANES, log: () => {}, fetchImpl });

    // Act
    await sut.start().catch(() => {});

    // Assert
    const [{ url, options }] = requests;
    assert.equal(url, 'https://slack.com/api/auth.test');
    assert.equal(options.method, 'POST');
    assert.deepEqual(options.headers, { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${BOT_TOKEN}` });
  });

  it('Given a lane whose project cannot name a channel, When started, Then the refusal keeps the channel error as its cause', async () => {
    // Arrange
    const fake = await startFakeSlack();
    const lanes = new Map([['b', { id: 'b', project: 'My.App', task: 't' }]]);
    const sut = createSlackAdapter({ config: CONFIG, lanes, log: () => {}, apiBase: fake.apiBase });

    try {
      // Act
      const error = await sut.start().catch((failure) => failure);

      // Assert
      assert.equal(error.cause.message, 'project My.App cannot name a Slack channel');
    } finally {
      await sut.stop();
      await fake.close();
    }
  });
});

describe('slack adapter mention answerers', () => {
  it('Given mention answerers, When an ask is posted, Then its text starts with <@U-1>', async () => {
    // Arrange
    const fake = await startFakeSlack();
    const sut = createSlackAdapter({ config: { ...CONFIG, mention: 'answerers' }, lanes: LANES, log: () => {}, apiBase: fake.apiBase });
    await sut.start();

    try {
      // Act
      await sut.post(LANE, ASK);

      // Assert
      const ask = callsOf(fake, 'chat.postMessage').at(-1);
      assert.ok(ask.form.text.startsWith('<@U-1> '));
    } finally {
      await sut.stop();
      await fake.close();
    }
  });
});
