// Slack AskPort over the Web API (fetch) and Socket Mode (global WebSocket); no dependency.
// Tokens are read from the config once and only ever travel in an Authorization header:
// they never reach a log line or an error message.

import { createSubscribers } from './routing.js';
import { createChannels, createOnce, slackFailure } from './slack-channels.js';
import { isoOfTs, mentionOf, parseSlackEnvelope, renderSlackAsk, renderSlackRoot, renderSlackSettled, titleOf } from './slack-wire.js';

const DEFAULT_API_BASE = 'https://slack.com/api';
const DEFAULT_RECONNECT_MS = 5000;
const MAX_RECONNECT_MS = 300000;
const BACKOFF_FACTOR = 2;
const MS_PER_S = 1000;

export const createSlackAdapter = ({
  config,
  lanes,
  log,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = fetch,
  WebSocketImpl = globalThis.WebSocket,
  reconnectDelayMs = DEFAULT_RECONNECT_MS,
  maxReconnectDelayMs = MAX_RECONNECT_MS,
  now = Date.now,
}) => {
  const threads = createOnce();
  const mention = mentionOf(config);
  let botId;
  let socket;
  let stopped = false;
  let timer;
  let retryDelayMs = reconnectDelayMs;

  const call = async (method, fields, token = config.botToken) => {
    const response = await fetchImpl(`${apiBase}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${token}` },
      body: new URLSearchParams(fields),
    });
    const result = await response.json();
    if (!result.ok) throw slackFailure(method, result.error);
    return result;
  };

  const channels = createChannels({ config, call });

  const assertNameable = (lane) => {
    try {
      channels.assertNameable(lane.project);
    } catch (error) {
      throw new Error(`slack lane ${lane.id}: ${error.message}`, { cause: error });
    }
  };

  const openThread = async (lane) => {
    const channel = await channels.of(lane.project);
    const { ts } = await call('chat.postMessage', { channel, text: renderSlackRoot(lane).text });
    return { channel, rootTs: ts };
  };

  const threadOf = (lane) => threads.run(lane.id, () => openThread(lane));

  const notice = async (postRef, text) => {
    await call('chat.postMessage', { channel: postRef.channel, thread_ts: postRef.rootTs, text });
  };

  const subscribers = createSubscribers({ name: 'slack', now, log });

  const isButton = (parsed) => parsed.candidate.text === undefined;

  const routeText = (parsed) =>
    subscribers.routeText((postRef) => postRef.rootTs === parsed.threadTs, { id: Number(parsed.postTs), candidate: parsed.candidate });

  const dispatch = (parsed) => {
    if (isButton(parsed)) subscribers.offerTo((postRef) => postRef.ts === parsed.postTs, parsed.candidate);
    else routeText(parsed);
  };

  // A failed history read is logged, never thrown: the ask keeps listening to live messages.
  const catchUpSafely = (subscriber, since) =>
    catchUp(subscriber, since).catch((error) => log(`slack catch-up failed lane=${subscriber.postRef.laneId} error=${error.message}`));

  const resumeSubscribers = () => {
    for (const subscriber of subscribers.open()) {
      catchUpSafely(subscriber, isoOfTs(subscriber.lastId));
    }
  };

  const onHello = () => {
    retryDelayMs = reconnectDelayMs;
    resumeSubscribers();
  };

  // Acked before it is read: an envelope this adapter cannot parse must not be sent again.
  const onEnvelope = (ws, envelope) => {
    if (envelope.envelope_id) ws.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
    const parsed = parseSlackEnvelope(envelope, botId);
    if (parsed.kind === 'candidate') dispatch(parsed);
    if (parsed.kind === 'hello') onHello();
    if (parsed.kind === 'disconnect') reconnect(ws, 'disconnect');
  };

  // One frame the adapter cannot read is logged and dropped: it must not end the daemon.
  const onMessage = (ws) => (event) => {
    try {
      onEnvelope(ws, JSON.parse(event.data));
    } catch (error) {
      log(`slack envelope unreadable error=${error.message}`);
    }
  };

  const open = async () => {
    const { url } = await call('apps.connections.open', {}, config.appToken);
    const ws = new WebSocketImpl(url);
    socket = ws;
    ws.onmessage = onMessage(ws);
    ws.onclose = () => reconnect(ws, 'close');
  };

  // Each attempt doubles the next wait up to the cap, so an outage is not polled at a fixed rate; a hello resets it.
  const scheduleRetry = () => {
    timer = setTimeout(retryOpen, retryDelayMs);
    retryDelayMs = Math.min(retryDelayMs * BACKOFF_FACTOR, maxReconnectDelayMs);
  };

  const retryOpen = async () => {
    try {
      await open();
    } catch (error) {
      log(`slack reconnect failed error=${error.message} retry-in-ms=${retryDelayMs}`);
      scheduleRetry();
    }
  };

  // A disconnect envelope and the socket close both announce the same loss: only the live socket counts.
  const reconnect = (ws, reason) => {
    if (stopped || ws !== socket) return;
    socket = undefined;
    log(`slack reconnect reason=${reason} retry-in-ms=${retryDelayMs}`);
    ws.close();
    scheduleRetry();
  };

  const catchUp = async (subscriber, since) => {
    const { messages } = await call('conversations.replies', {
      channel: subscriber.postRef.channel,
      ts: subscriber.postRef.rootTs,
      oldest: String(Date.parse(since) / MS_PER_S),
    });
    for (const message of messages) {
      if (Number(message.ts) <= Number(subscriber.postRef.ts)) continue;
      const parsed = parseSlackEnvelope({ type: 'events_api', payload: { event: { type: 'message', ...message } } }, botId);
      if (parsed.kind === 'candidate') routeText(parsed);
    }
  };

  return {
    get botId() {
      return botId;
    },
    start: async () => {
      botId = (await call('auth.test', {})).user_id;
      [...lanes.values()].forEach(assertNameable);
      await open();
    },
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      subscribers.wakeAll();
      socket?.close();
    },
    settle: async (postRef, outcome) => {
      subscribers.settle((each) => each.ts === postRef.ts);
      const { text, blocks } = renderSlackSettled(postRef.title, { kind: postRef.kind, body: postRef.body }, outcome);
      await call('chat.update', { channel: postRef.channel, ts: postRef.ts, text, blocks: JSON.stringify(blocks) });
    },
    notice,
    forget: (laneId) => threads.forget(laneId),
    candidates: async function* (postRef, since) {
      const subscriber = subscribers.add(postRef, Number(postRef.ts));
      try {
        await catchUpSafely(subscriber, since);
        while (!stopped && !subscriber.ended) {
          if (subscriber.queue.length === 0) await new Promise((resolve) => (subscriber.wake = resolve));
          while (subscriber.queue.length > 0) yield subscriber.queue.shift();
        }
      } finally {
        subscribers.remove(subscriber);
      }
    },
    post: async (lane, ask) => {
      const { channel, rootTs } = await threadOf(lane);
      const { text, blocks } = renderSlackAsk(lane, ask, mention);
      const { ts } = await call('chat.postMessage', { channel, thread_ts: rootTs, text, blocks: JSON.stringify(blocks) });
      return { laneId: lane.id, channel, rootTs, ts, at: isoOfTs(ts), kind: ask.kind, body: ask.body, title: titleOf(lane) };
    },
  };
};
