// The ask lifecycle: post once, consume candidates, apply authority, first answer wins,
// deliver to the waiters present. Chat text is data; only a chosen label or free text ever
// reaches the session.

import { createHash } from 'node:crypto';
import { AUTHORITY, EXPIRED_NOTICE, REPLY_GRAMMAR, UNROUTABLE_NOTICE, authorise, expire, isSettled, openAsk, parseReply, settle } from './core.js';

/**
 * @typedef {{ id: string, project: string, task: string }} Lane
 * @typedef {{ questionIndex: number, value: *, authorId: string, authorName: string, at: string }
 *   | { text: string, authorId: string, authorName: string, at: string }
 *   | { unroutable: true, authorId: string, authorName: string, at: string }} Candidate
 * @typedef {{ id: string, at: string }} PostRef  always carries `at`
 * @typedef {object} AskPort
 * @property {(lane: Lane, ask: { kind: string, body: object }) => Promise<PostRef>} post
 * @property {(postRef: PostRef, since: string) => AsyncIterable<Candidate>} candidates
 * @property {(postRef: PostRef, outcome: object) => Promise<void>} settle
 * @property {(postRef: PostRef, text: string) => Promise<void>} notice
 * @property {string | undefined} botId
 */

export const EXPIRY_GRACE_S = 120;
export const HEARTBEAT_S = 60;
const MS_PER_S = 1000;

// The client's key only says "the same ask again"; the relay scopes it to the lane the socket
// binds and to the exact body, so no client can reattach to another lane's or another
// action's open ask by sending its key.
export const scopedKey = (request, lane) =>
  `${lane.id}:${request.key}:${createHash('sha256').update(JSON.stringify(request.body)).digest('hex')}`;

const questionCount = ({ body }) => body.questions.length;

const isValidValue = (request, { questionIndex, value }) => {
  const question = request.body.questions[questionIndex];
  const labels = [value].flat();
  // An empty selection is no answer: it must not settle the question ahead of a real one.
  return question !== undefined && labels.length > 0 && labels.every((label) => question.options.includes(label));
};

const interpretText = (request, text) => {
  const parsed = parseReply(text, request.body.questions);
  return parsed.kind === 'answers' ? parsed.answers : [];
};

const hookReply = (request, winners) => ({
  ok: true,
  answers: Object.fromEntries(winners.map((w, i) => [request.body.questions[i].question, w.value])),
  authors: Object.fromEntries(winners.map((w, i) => [request.body.questions[i].question, w.authorName])),
});

const toWinner = (candidate, answer) => ({
  questionIndex: answer.questionIndex,
  value: answer.value,
  authorId: candidate.authorId,
  authorName: candidate.authorName,
  at: candidate.at,
});

const GLOBAL_TIMERS = { setTimeout, clearTimeout, setInterval, clearInterval };

export const createRelay = ({ adapter, authority, log, now = Date.now, timers = GLOBAL_TIMERS }) => {
  const entries = new Map();
  const posting = new Set();
  const policy = { ...authority, botId: adapter.botId };
  let closed = false;

  // The same ask may already be open again under a newer post, which is not this entry's to close.
  const evict = (entry) => {
    if (entries.get(entry.scoped) !== entry) return;
    entries.delete(entry.scoped);
  };

  const notify = async ({ request, postRef }, text) => {
    try {
      await adapter.notice(postRef, text);
    } catch (error) {
      log(`notice-failed key=${request.key} error=${error.message}`);
    }
  };

  const expireEntry = async (entry) => {
    const { request, postRef } = entry;
    entry.state = expire(entry.state);
    evict(entry);
    await adapter.settle(postRef, { expired: true });
    await notify(entry, EXPIRED_NOTICE);
    log(`expired key=${request.key}`);
  };

  const armGrace = (entry) => {
    entry.grace = timers.setTimeout(() => {
      expireEntry(entry).catch((error) => log(`expire-failed key=${entry.request.key} error=${error.message}`));
    }, EXPIRY_GRACE_S * MS_PER_S);
  };

  const cancelGrace = (entry) => {
    timers.clearTimeout(entry.grace);
    entry.grace = undefined;
  };

  const settlePost = async (entry) => {
    try {
      await adapter.settle(entry.postRef, { answered: entry.state.winners });
    } catch (error) {
      log(`settle-failed key=${entry.request.key} error=${error.message}`);
    }
  };

  const finish = async (entry) => {
    const { request, state, waiters } = entry;
    cancelGrace(entry);
    evict(entry);
    const reply = hookReply(request, state.winners);
    for (const waiter of waiters) waiter.deliver(reply);
    const names = state.winners.map((w) => w.authorName).join(',');
    const outcome = waiters.size > 0 ? 'deliver' : 'settled-undelivered';
    log(`${outcome} key=${request.key} author=${names} answerAt=${state.winners.map((w) => w.at).sort().at(-1)}`);
    await settlePost(entry);
  };

  const accept = async (entry, candidate, answer) => {
    const { state, notice } = settle(entry.state, toWinner(candidate, answer));
    entry.state = state;
    if (!notice) return;
    log(`notice key=${entry.request.key} author=${candidate.authorId} text=${notice}`);
    await notify(entry, notice);
  };

  const answersOf = (entry, candidate) => {
    if (candidate.text === undefined) return isValidValue(entry.request, candidate) ? [candidate] : null;
    return interpretText(entry.request, candidate.text);
  };

  const hear = async (entry, candidate) => {
    if (candidate.unroutable) return notify(entry, UNROUTABLE_NOTICE);
    const answers = answersOf(entry, candidate);
    if (answers === null) return log(`invalid-value author=${candidate.authorId} key=${entry.request.key}`);
    if (answers.length === 0) return notify(entry, REPLY_GRAMMAR);
    const wasSettled = isSettled(entry.state);
    for (const answer of answers) await accept(entry, candidate, answer);
    if (!wasSettled && isSettled(entry.state)) await finish(entry);
  };

  // The relay's own posts are dropped silently; an author off the allow-list is dropped and logged.
  const onCandidate = async (entry, candidate) => {
    const verdict = authorise(candidate.authorId, policy);
    if (verdict === AUTHORITY.IGNORED) log(`ignored author=${candidate.authorId} key=${entry.request.key}`);
    if (verdict !== AUTHORITY.ALLOWED) return;
    await hear(entry, candidate);
  };

  // Never ends on settle: later answers still get their notice.
  const consume = async (entry) => {
    try {
      for await (const candidate of adapter.candidates(entry.postRef, entry.postRef.at)) {
        if (closed) return;
        await onCandidate(entry, candidate);
      }
    } catch (error) {
      log(`consume-failed key=${entry.request.key} error=${error.message}`);
    }
  };

  const track = (request, scoped, postRef, laneId) => {
    const entry = { request, scoped, postRef, laneId, state: openAsk(questionCount(request)), waiters: new Set() };
    entries.set(scoped, entry);
    return entry;
  };

  // Until the post returns there is no entry, yet the lane is in use: its asker may already have left.
  const postAs = async (lane, request, scoped) => {
    const inFlight = { laneId: lane.id };
    posting.add(inFlight);
    try {
      const postRef = await adapter.post(lane, { kind: request.kind, body: request.body });
      return track(request, scoped, postRef, lane.id);
    } finally {
      posting.delete(inFlight);
    }
  };

  const postNew = async (lane, request, scoped) => {
    const entry = await postAs(lane, request, scoped);
    const { postRef } = entry;
    log(`post key=${request.key} lane=${lane.id} kind=${request.kind} postAt=${postRef.at} sentAt=${new Date(now()).toISOString()}`);
    consume(entry);
    return entry;
  };

  const entryFor = async (lane, request, scoped) => {
    const known = entries.get(scoped);
    if (known) {
      log(`reattach key=${request.key} (no second post)`);
      return known;
    }
    return postNew(lane, request, scoped);
  };

  const ask = async (lane, request, waiter) => {
    const entry = await entryFor(lane, request, scopedKey(request, lane));
    cancelGrace(entry);
    entry.waiters.add(waiter);
    waiter.onClose(() => {
      entry.waiters.delete(waiter);
      if (closed || entry.waiters.size > 0 || isSettled(entry.state)) return;
      log(`orphaned key=${request.key}`);
      armGrace(entry);
    });
  };

  const startHeartbeat = (everyS = HEARTBEAT_S) => {
    const timer = timers.setInterval(() => log(`heartbeat open=${entries.size}`), everyS * MS_PER_S);
    return () => timers.clearInterval(timer);
  };

  // Once closed, nothing logs or arms a timer any more: the caller's log and clock may be gone.
  const close = () => {
    closed = true;
    for (const entry of entries.values()) cancelGrace(entry);
    entries.clear();
  };

  const isIdle = (laneId) => ![...entries.values(), ...posting].some((held) => held.laneId === laneId);

  return { ask, startHeartbeat, close, isIdle };
};
