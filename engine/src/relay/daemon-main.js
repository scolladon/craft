import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createCannedAdapter } from './adapters/canned.js';
import { createSlackAdapter } from './adapters/slack.js';
import { loadConfig } from './config.js';
import { parseLaneTable } from './lanes.js';
import { HEARTBEAT_S, createRelay } from './relay.js';

export const ASK_KINDS = Object.freeze(['question']);

const CONTROL_CHARACTER = /[\p{Cc}\u{2028}\u{2029}]/u;

// Logged text must never start a line of its own: heartbeat lines in the log are trusted.
export const oneLine = (text) => text.replace(new RegExp(CONTROL_CHARACTER, 'gu'), ' ');

const isNonEmptyString = (value) => typeof value === 'string' && value !== '';

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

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
  if (!ASK_KINDS.includes(request.kind)) return `kind must be one of ${ASK_KINDS.join(',')}`;
  return bodyProblem(request);
};

const OPTIONS = {
  adapter: { type: 'string', default: 'slack' },
  lanes: { type: 'string' },
  'sock-dir': { type: 'string' },
  state: { type: 'string' },
  config: { type: 'string' },
  'heartbeat-s': { type: 'string', default: String(HEARTBEAT_S) },
  'canned-delay-s': { type: 'string', default: '60' },
  'canned-choice': { type: 'string', default: '1' },
  'canned-script': { type: 'string' },
};

export const MAX_SOCKET_PATH_BYTES = 104;
const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY_FILE = 0o600;
const CANNED = 'canned';

export const socketPathProblem = (sockDir, lanes) => {
  for (const lane of lanes.values()) {
    const bytes = Buffer.byteLength(join(sockDir, `${lane.id}.sock`));
    if (bytes > MAX_SOCKET_PATH_BYTES) return `lane ${lane.id}: socket path is ${bytes} bytes, over ${MAX_SOCKET_PATH_BYTES}`;
  }
  return null;
};

const parseOptions = (argv) => {
  const { values } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: false });
  if (!values.lanes || !values['sock-dir'] || !values.state) {
    throw new Error('--lanes, --sock-dir and --state are required');
  }
  return values;
};

const readAuthority = (args) => {
  if (args.config) return loadConfig(args.config, args.adapter);
  if (args.adapter !== CANNED) throw new Error(`adapter ${args.adapter} requires --config`);
  return { allowList: [CANNED] };
};

const readStartInputs = (argv) => {
  const args = parseOptions(argv);
  const lanes = parseLaneTable(readFileSync(args.lanes, 'utf8'));
  const problem = socketPathProblem(args['sock-dir'], lanes);
  if (problem) throw new Error(problem);
  return { args, lanes, authority: readAuthority(args) };
};

const prepareDirectories = ({ state, 'sock-dir': sockDir }) => {
  mkdirSync(state, { recursive: true, mode: OWNER_ONLY_DIR });
  mkdirSync(sockDir, { recursive: true, mode: OWNER_ONLY_DIR });
  chmodSync(sockDir, OWNER_ONLY_DIR);
};

const createLog = (state, now = Date.now) => (line) =>
  appendFileSync(join(state, 'relay.log'), `${new Date(now()).toISOString()} ${oneLine(line)}\n`, { mode: OWNER_ONLY_FILE });

// Only slack and canned reach this point: readAuthority has already refused every other name.
const defaultCreateAdapter = (name, { config, lanes, log, args }) => {
  if (name === 'slack') return createSlackAdapter({ config, lanes, log });
  const scriptPath = args['canned-script'];
  return createCannedAdapter({
    delayS: Number(args['canned-delay-s']),
    choice: Number(args['canned-choice']),
    script: scriptPath ? JSON.parse(readFileSync(scriptPath, 'utf8')) : {},
  });
};

const startAdapter = async (io, { args, lanes, authority }, log) => {
  const createAdapter = io.createAdapter ?? defaultCreateAdapter;
  const adapter = createAdapter(args.adapter, { config: authority, lanes, log, args });
  await adapter.start?.();
  return adapter;
};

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

const parseRequest = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

const refuseRequest = (socket, reason, log) => {
  log(`refused-request reason=${reason}`);
  socket.end(`${JSON.stringify({ ok: false, reason })}\n`);
};

const serve = async ({ relay, lane, log }, socket, line) => {
  const request = parseRequest(line);
  const problem = request === undefined ? 'not JSON' : requestProblem(request);
  if (problem) return refuseRequest(socket, problem, log);
  try {
    await relay.ask(lane, request, socketWaiter(socket, request, log));
  } catch (error) {
    refuseRequest(socket, `ask failed: ${error.message}`, log);
  }
};

// One request per connection: whatever a client writes after its first line is never read.
const handle = (context) => (socket) => {
  let buffer = '';
  const onData = (chunk) => {
    buffer += chunk;
    if (!buffer.includes('\n')) return;
    socket.off('data', onData);
    socket.resume();
    serve(context, socket, buffer.slice(0, buffer.indexOf('\n')));
  };
  socket.setEncoding('utf8');
  socket.on('data', onData);
  socket.on('error', (error) => context.log(`socket-error lane=${context.lane.id} error=${error.message}`));
};

const listenOn = (context, sockDir) =>
  new Promise((resolve, reject) => {
    const path = join(sockDir, `${context.lane.id}.sock`);
    const server = createServer(handle(context));
    const fail = (error) => reject(new Error(`lane ${context.lane.id}: ${error.message}`));
    server.on('error', fail);
    try {
      if (existsSync(path)) rmSync(path);
      server.listen(path, () => {
        chmodSync(path, OWNER_ONLY_FILE);
        resolve(server);
      });
    } catch (error) {
      fail(error);
    }
  });

const closeServer = (server) => new Promise((resolve) => (server.listening ? server.close(() => resolve()) : resolve()));

const listenAll = async (relay, { lanes }, sockDir, log) => {
  const settled = await Promise.allSettled([...lanes.values()].map((lane) => listenOn({ relay, lane, log }, sockDir)));
  const servers = settled.filter((outcome) => outcome.status === 'fulfilled').map((outcome) => outcome.value);
  const failure = settled.find((outcome) => outcome.status === 'rejected');
  if (!failure) return servers;
  await Promise.all(servers.map(closeServer));
  throw failure.reason;
};

const listenOrStopAdapter = async (relay, inputs, adapter, log) => {
  try {
    return await listenAll(relay, inputs, inputs.args['sock-dir'], log);
  } catch (error) {
    await adapter.stop?.();
    throw error;
  }
};

const serveLanes = async (inputs, adapter, io, log) => {
  const { args, lanes, authority } = inputs;
  const relay = createRelay({ adapter, authority, log, now: io.now, timers: io.timers });
  const servers = await listenOrStopAdapter(relay, inputs, adapter, log);
  const stopHeartbeat = relay.startHeartbeat(Number(args['heartbeat-s']));
  log(`listening adapter=${args.adapter} lanes=${lanes.size} sock-dir=${args['sock-dir']} pid=${process.pid}`);
  return async () => {
    stopHeartbeat();
    await Promise.all(servers.map(closeServer));
    await adapter.stop?.();
  };
};

const start = async (argv, io) => {
  const inputs = readStartInputs(argv);
  prepareDirectories(inputs.args);
  const log = createLog(inputs.args.state, io.now);
  const adapter = await startAdapter(io, inputs, log);
  return { code: 0, close: await serveLanes(inputs, adapter, io, log) };
};

export const main = async (argv, io) => {
  try {
    return await start(argv, io);
  } catch (error) {
    io.stderr.write(`relay: refused to start: ${error.message}\n`);
    return { code: 1 };
  }
};
