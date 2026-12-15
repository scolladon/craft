import { join } from 'node:path';
import { askBody, dedupeKey, isRelayable, toAskHookOutput } from './answer-mapping.js';
import { discoverRegistration } from './discover.js';
import { CONTROL_SOCKET, REGISTERED_LANE, laneSocketPath, relayHomeOf, sockDirOf } from './home.js';
import { isObject, parseJson } from './json.js';
import { oneLine } from './one-line.js';

const REGISTER_DEADLINE_MS = 5000;
const REGISTER_TIMEOUT_REASON = 'register timed out';
const MAX_REASON_LENGTH = 300;

// A payload the mapping cannot read yields no request, so the hook falls back before it connects.
const requestOf = (payload) => {
  try {
    return { op: 'ask', key: dedupeKey(payload), kind: 'question', body: askBody(payload) };
    // equivalent mutant (empty catch block): a function that falls off its end returns undefined, as the removed statement did.
  } catch {
    return undefined;
  }
};

const refusalOf = (reply) => {
  if (reply === undefined || reply === null) return 'unparseable reply';
  if (reply.ok !== true) return `daemon refused: ${reply.reason}`;
  return null;
};

const replyProblem = (reply) => {
  const refusal = refusalOf(reply);
  if (refusal) return refusal;
  if (!isObject(reply.answers)) return 'reply without answers';
  return null;
};

// Only the first outcome counts: a late close or a second line must change nothing.
const firstOutcomeOf = (socket, onFirst) => {
  let handled = false;
  return (action) => {
    if (handled) return;
    handled = true;
    onFirst();
    socket.destroy();
    action();
  };
};

const unreachableByDefault = (code) => `daemon unreachable (${code})`;

const exchange = (
  { connect, socketPath, request, unreachable = unreachableByDefault, deadline },
  onReplyLine,
  fallBack,
) => {
  const socket = connect(socketPath);
  const timer = deadline && setTimeout(() => finish(() => fallBack(deadline.reason)), deadline.ms);
  const finish = firstOutcomeOf(socket, () => clearTimeout(timer));
  let buffer = '';
  // Decoded as a stream: a character split across two chunks must not be mangled.
  // equivalent mutant (empty encoding): the stream decoder maps an empty name to utf8.
  socket.setEncoding('utf8');
  socket.on('error', (error) => finish(() => fallBack(unreachable(error.code))));
  socket.on('connect', () => socket.write(`${JSON.stringify(request)}\n`));
  socket.on('close', () => finish(() => fallBack('daemon closed without a reply')));
  socket.on('data', (chunk) => {
    buffer += chunk;
    const end = buffer.indexOf('\n');
    if (end >= 0) finish(() => onReplyLine(buffer.slice(0, end)));
  });
};

const answerWith = ({ payload, stdout }, fallBack, settle) => (line) => {
  const reply = parseJson(line);
  const problem = replyProblem(reply);
  if (problem) return fallBack(problem);
  stdout.write(JSON.stringify(toAskHookOutput(payload, reply.answers)));
  settle();
};

// A reason may quote a manifest or a daemon reply: neither may add a line, drive the terminal or flood it.
// Cut by character, not by code unit, so the last one is never half of a pair.
const plainReason = (reason) => [...oneLine(reason)].slice(0, MAX_REASON_LENGTH).join('');

const fallBackOf = (stderr, resolve) => (reason) => {
  stderr.write(`relay-hook: ${plainReason(reason)}; falling back to the session prompt\n`);
  resolve();
};

export const runHook = ({ stdin, env, stdout, stderr, connect }) =>
  new Promise((resolve) => {
    const fallBack = fallBackOf(stderr, resolve);
    const payload = parseJson(stdin);
    if (payload === undefined || payload === null) return fallBack('unparseable stdin');
    if (!isRelayable(payload)) return resolve();
    if (!env.RELAY_SOCKET) return fallBack('RELAY_SOCKET unset');
    const request = requestOf(payload);
    if (!request) return fallBack('unrelayable payload');
    exchange({ connect, socketPath: env.RELAY_SOCKET, request }, answerWith({ payload, stdout }, fallBack, resolve), fallBack);
  });

const registerReplyProblem = (reply) => {
  const refusal = refusalOf(reply);
  if (refusal) return refusal;
  if (typeof reply.lane !== 'string' || !REGISTERED_LANE.test(reply.lane)) return 'reply without a valid lane';
  return null;
};

const register = ({ connect, socketDir, request, deadlineMs }, fallBack, onLane) =>
  exchange(
    {
      connect,
      socketPath: join(socketDir, CONTROL_SOCKET),
      request,
      unreachable: (code) => `relay not running (${code})`,
      deadline: { ms: deadlineMs, reason: REGISTER_TIMEOUT_REASON },
    },
    (line) => {
      const reply = parseJson(line);
      const problem = registerReplyProblem(reply);
      if (problem) return fallBack(problem);
      onLane(reply.lane);
    },
    fallBack,
  );

const isBackgroundSession = (env) => !env.RELAY_SOCKET && Boolean(env.CLAUDE_JOB_DIR);

const routeRegistered = (
  { found, payload, env, stdout, connect, home, registerDeadlineMs = REGISTER_DEADLINE_MS },
  fallBack,
  resolve,
) => {
  if (found.silent) return resolve();
  if (found.reason) return fallBack(found.reason);
  const ask = requestOf(payload);
  if (!ask) return fallBack('unrelayable payload');
  const socketDir = sockDirOf(relayHomeOf(env, home));
  const answer = answerWith({ payload, stdout }, fallBack, resolve);
  register({ connect, socketDir, request: found.request, deadlineMs: registerDeadlineMs }, fallBack, (lane) =>
    exchange({ connect, socketPath: laneSocketPath(socketDir, lane), request: ask }, answer, fallBack),
  );
};

export const runPluginHook = (io) =>
  new Promise((resolve) => {
    const { stdin, env, stderr, run, readOptIn } = io;
    const fallBack = fallBackOf(stderr, resolve);
    const payload = parseJson(stdin);
    if (payload === undefined || payload === null) return fallBack('unparseable stdin');
    if (!isRelayable(payload) || !isBackgroundSession(env)) return resolve();
    discoverRegistration({ env, payload, run, readOptIn })
      .then((found) => routeRegistered({ ...io, found, payload }, fallBack, resolve))
      .catch((error) => fallBack(`registration failed (${error.message})`));
  });
