import { isObject, parseJson } from './json.js';
import { registerProblem } from './lanes.js';

const ASK_KINDS = Object.freeze(['question']);

const CONTROL_CHARACTER = /[\p{Cc}\u{2028}\u{2029}]/u;

const isNonEmptyString = (value) => typeof value === 'string' && value !== '';

const isValidQuestion = (question) =>
  isObject(question) && typeof question.question === 'string' && Array.isArray(question.options) && question.options.length > 0;

const bodyProblem = ({ body }) => {
  if (!isObject(body)) return 'body must be an object';
  const { questions } = body;
  return Array.isArray(questions) && questions.length > 0 && questions.every(isValidQuestion)
    ? null
    : 'question needs questions each with a question and options';
};

export const requestProblem = (request) => {
  if (!isObject(request)) return 'request must be an object';
  if (request.op !== 'ask') return 'only ask is accepted';
  if (!isNonEmptyString(request.key)) return 'key must be a non-empty string';
  if (CONTROL_CHARACTER.test(request.key)) return 'key must hold no control character';
  // equivalent mutant (join separator becomes empty): ASK_KINDS is frozen with one entry, and a one-entry join has no separator.
  if (!ASK_KINDS.includes(request.kind)) return `kind must be one of ${ASK_KINDS.join(',')}`;
  return bodyProblem(request);
};

export const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_REGISTER_BYTES = 4096;

const socketWaiter = (socket, request, log) => ({
  deliver: (reply) => {
    if (socket.destroyed) {
      log(`undelivered key=${request.key} (waiter gone; decision dropped)`);
      return;
    }
    socket.write(`${JSON.stringify(reply)}\n`);
  },
  // The client may drop while the ask is still being posted: its close event is then already past.
  onClose: (listener) => (socket.destroyed ? listener() : socket.on('close', listener)),
});

const refuseRequest = (socket, reason, log) => {
  log(`refused-request reason=${reason}`);
  socket.end(`${JSON.stringify({ ok: false, reason })}\n`);
};

const serve = async ({ relay, lane, log }, socket, line) => {
  const request = parseJson(line);
  const problem = request === undefined ? 'not JSON' : requestProblem(request);
  if (problem) return refuseRequest(socket, problem, log);
  try {
    await relay.ask(lane, request, socketWaiter(socket, request, log));
  } catch (error) {
    refuseRequest(socket, `ask failed: ${error.message}`, log);
  }
};

// Collects the first line only, and only up to the bound: null says the bound was passed.
const firstLineReader = (maxBytes, onLine) => {
  const parts = [];
  let bytes = 0;
  return (chunk) => {
    const end = chunk.indexOf('\n');
    const part = end < 0 ? chunk : chunk.slice(0, end);
    parts.push(part);
    bytes += Buffer.byteLength(part);
    if (bytes > maxBytes) return onLine(null);
    if (end >= 0) onLine(parts.join(''));
  };
};

// One request per connection: whatever a client writes after its first line is never read.
const readOneLine = ({ sockets, log }, socket, { maxBytes, onLine, label }) => {
  const onData = firstLineReader(maxBytes, (line) => {
    socket.off('data', onData);
    if (line !== null) return onLine(line);
    refuseRequest(socket, 'request too large', log);
    socket.destroySoon();
  });
  sockets.add(socket);
  // equivalent mutant (empty encoding): the stream decoder maps an empty name to utf8.
  socket.setEncoding('utf8');
  socket.on('data', onData);
  socket.on('close', () => sockets.delete(socket));
  socket.on('error', (error) => log(`socket-error ${label} error=${error.message}`));
};

export const handle = (context) => (socket) =>
  readOneLine(context, socket, {
    maxBytes: MAX_REQUEST_BYTES,
    onLine: (line) => serve(context, socket, line),
    label: `lane=${context.lane.id}`,
  });

const serveRegister = async ({ register, log }, socket, line) => {
  const request = parseJson(line);
  const problem = request === undefined ? 'not JSON' : registerProblem(request);
  if (problem) return refuseRequest(socket, problem, log);
  const { id, refused } = await register(request);
  if (refused) return refuseRequest(socket, refused, log);
  socket.end(`${JSON.stringify({ ok: true, lane: id })}\n`);
};

export const handleRegister = (context) => (socket) =>
  readOneLine(context, socket, {
    maxBytes: MAX_REGISTER_BYTES,
    onLine: (line) => serveRegister(context, socket, line),
    label: 'control',
  });
