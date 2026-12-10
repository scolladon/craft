import { askBody, dedupeKey, isRelayable, toAskHookOutput } from './answer-mapping.js';
import { isObject, parseJson } from './json.js';

// A payload the mapping cannot read yields no request, so the hook falls back before it connects.
const requestOf = (payload) => {
  try {
    return { op: 'ask', key: dedupeKey(payload), kind: 'question', body: askBody(payload) };
    // equivalent mutant (empty catch block): a function that falls off its end returns undefined, as the removed statement did.
  } catch {
    return undefined;
  }
};

const replyProblem = (reply) => {
  if (reply === undefined || reply === null) return 'unparseable reply';
  if (reply.ok !== true) return `daemon refused: ${reply.reason}`;
  if (!isObject(reply.answers)) return 'reply without answers';
  return null;
};

// Only the first outcome counts: a late close or a second line must change nothing.
const firstOutcomeOf = (socket) => {
  let handled = false;
  return (action) => {
    if (handled) return;
    handled = true;
    socket.destroy();
    action();
  };
};

const exchange = ({ connect, socketPath, request }, onReplyLine, fallBack) => {
  const socket = connect(socketPath);
  const finish = firstOutcomeOf(socket);
  let buffer = '';
  // Decoded as a stream: a character split across two chunks must not be mangled.
  // equivalent mutant (empty encoding): the stream decoder maps an empty name to utf8.
  socket.setEncoding('utf8');
  socket.on('error', (error) => finish(() => fallBack(`daemon unreachable (${error.code})`)));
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

export const runHook = ({ stdin, env, stdout, stderr, connect }) =>
  new Promise((resolve) => {
    const fallBack = (reason) => {
      stderr.write(`relay-hook: ${reason}; falling back to the session prompt\n`);
      resolve();
    };
    const payload = parseJson(stdin);
    if (payload === undefined || payload === null) return fallBack('unparseable stdin');
    if (!isRelayable(payload)) return resolve();
    if (!env.RELAY_SOCKET) return fallBack('RELAY_SOCKET unset');
    const request = requestOf(payload);
    if (!request) return fallBack('unrelayable payload');
    exchange({ connect, socketPath: env.RELAY_SOCKET, request }, answerWith({ payload, stdout }, fallBack, resolve), fallBack);
  });
