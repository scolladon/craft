import { askBody, dedupeKey, isRelayable, toAskHookOutput } from './answer-mapping.js';

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const hasAnswers = (reply) =>
  reply.answers !== null && typeof reply.answers === 'object' && !Array.isArray(reply.answers);

const buildRequest = (payload) => ({
  op: 'ask',
  key: dedupeKey(payload),
  kind: 'question',
  body: askBody(payload),
});

const relayAsk = (payload, socketPath, { stdout, connect }, settle, fallBack) => {
  const socket = connect(socketPath);
  let buffer = '';
  let handled = false;
  const finish = (action) => {
    if (handled) return;
    handled = true;
    socket.destroy();
    action();
  };
  const onReplyLine = (line) => {
    const reply = parseJson(line);
    if (reply === undefined || reply === null) return fallBack('unparseable reply');
    if (reply.ok !== true) return fallBack(`daemon refused: ${reply.reason}`);
    if (!hasAnswers(reply)) return fallBack('reply without answers');
    stdout.write(JSON.stringify(toAskHookOutput(payload, reply.answers)));
    settle();
  };
  socket.on('error', (error) => finish(() => fallBack(`daemon unreachable (${error.code})`)));
  socket.on('connect', () => socket.write(`${JSON.stringify(buildRequest(payload))}\n`));
  socket.on('close', () => finish(() => fallBack('daemon closed without a reply')));
  socket.on('data', (chunk) => {
    buffer += chunk;
    const end = buffer.indexOf('\n');
    if (end >= 0) finish(() => onReplyLine(buffer.slice(0, end)));
  });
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
    relayAsk(payload, env.RELAY_SOCKET, { stdout, connect }, resolve, fallBack);
  });
