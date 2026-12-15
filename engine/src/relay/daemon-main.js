import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createCannedAdapter } from './adapters/canned.js';
import { createSlackAdapter } from './adapters/slack.js';
import { loadConfig } from './config.js';
import { CONTROL_SOCKET } from './home.js';
import { isObject, parseJson } from './json.js';
import { MAX_REGISTERED_LANES, createLaneRegistry, parseLaneTable, registerProblem } from './lanes.js';
import { HEARTBEAT_S, createRelay } from './relay.js';

export const ASK_KINDS = Object.freeze(['question']);

const CONTROL_CHARACTER = /[\p{Cc}\u{2028}\u{2029}]/u;

// Logged text must never start a line of its own: heartbeat lines in the log are trusted.
export const oneLine = (text) => text.replace(new RegExp(CONTROL_CHARACTER, 'gu'), ' ');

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

const SLACK = 'slack';
const CANNED = 'canned';
const DEFAULT_CANNED_DELAY_S = 60;
const DEFAULT_CANNED_CHOICE = 1;

const OPTIONS = {
  adapter: { type: 'string', default: SLACK },
  lanes: { type: 'string' },
  'sock-dir': { type: 'string' },
  state: { type: 'string' },
  config: { type: 'string' },
  'heartbeat-s': { type: 'string', default: String(HEARTBEAT_S) },
  'canned-delay-s': { type: 'string', default: String(DEFAULT_CANNED_DELAY_S) },
  'canned-choice': { type: 'string', default: String(DEFAULT_CANNED_CHOICE) },
  'canned-script': { type: 'string' },
};

// The longest delay a timer takes: past it the runtime falls back to one millisecond.
// equivalent mutant (2 ** 31 + 1 for 2 ** 31 - 1): both 2147483647 and 2147483649 floor to 2147483 once divided by 1000.
const MAX_TIMER_S = Math.floor((2 ** 31 - 1) / 1000);

// A flag that is not the number it must be would reach a timer or an option index as NaN.
const NUMERIC_FLAGS = Object.freeze({
  'heartbeat-s': { accepts: (seconds) => seconds > 0 && seconds <= MAX_TIMER_S, wanted: `a positive number, at most ${MAX_TIMER_S}` },
  'canned-delay-s': { accepts: (seconds) => seconds >= 0 && seconds <= MAX_TIMER_S, wanted: `zero or a positive number, at most ${MAX_TIMER_S}` },
  'canned-choice': { accepts: (index) => Number.isInteger(index) && index > 0, wanted: 'a positive integer' },
});

export const MAX_SOCKET_PATH_BYTES = 104;
export const MAX_REQUEST_BYTES = 1024 * 1024;
export const MAX_REGISTER_BYTES = 4096;
const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY_FILE = 0o600;

const REGISTERED_ID_DIGITS = 16;
const REGISTERED_WORST_CASE_ID = `p_${'0'.repeat(REGISTERED_ID_DIGITS)}`;

const pathBytes = (sockDir, id) => Buffer.byteLength(join(sockDir, `${id}.sock`));

export const socketPathProblem = (sockDir, lanes) => {
  for (const lane of lanes.values()) {
    const bytes = pathBytes(sockDir, lane.id);
    if (bytes > MAX_SOCKET_PATH_BYTES) return `lane ${lane.id}: socket path is ${bytes} bytes, over ${MAX_SOCKET_PATH_BYTES}`;
  }
  const registeredBytes = pathBytes(sockDir, REGISTERED_WORST_CASE_ID);
  if (registeredBytes <= MAX_SOCKET_PATH_BYTES) return null;
  return `registered lanes: socket path is ${registeredBytes} bytes, over ${MAX_SOCKET_PATH_BYTES}`;
};

const numericFlag = (values, name) => {
  const { accepts, wanted } = NUMERIC_FLAGS[name];
  const number = values[name].trim() === '' ? Number.NaN : Number(values[name]);
  if (!Number.isFinite(number) || !accepts(number)) throw new Error(`--${name} must be ${wanted}`);
  return number;
};

const parseOptions = (argv) => {
  const { values } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: false });
  if (!values.lanes || !values['sock-dir'] || !values.state) {
    throw new Error('--lanes, --sock-dir and --state are required');
  }
  const numbers = Object.fromEntries(Object.keys(NUMERIC_FLAGS).map((name) => [name, numericFlag(values, name)]));
  return { ...values, ...numbers };
};

// The canned adapter answers by itself and reads no chat config, so a dry run never loads a token.
const readAuthority = (args) => {
  if (args.adapter === CANNED) return { allowList: [CANNED] };
  if (!args.config) throw new Error(`adapter ${args.adapter} requires --config`);
  return loadConfig(args.config, args.adapter);
};

const readStartInputs = (argv) => {
  const args = parseOptions(argv);
  const lanes = existsSync(args.lanes) ? parseLaneTable(readFileSync(args.lanes, 'utf8')) : new Map();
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
  if (name === SLACK) return createSlackAdapter({ config, lanes, log });
  const scriptPath = args['canned-script'];
  return createCannedAdapter({
    delayS: args['canned-delay-s'],
    choice: args['canned-choice'],
    // equivalent mutant (empty encoding reads a Buffer): JSON.parse stringifies the Buffer with the same utf-8 decoding.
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
const firstLineReader = (onLine, maxBytes = MAX_REQUEST_BYTES) => {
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
  const onData = firstLineReader((line) => {
    socket.off('data', onData);
    if (line !== null) return onLine(line);
    refuseRequest(socket, 'request too large', log);
    socket.destroySoon();
  }, maxBytes);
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

const listenAt = (path, onConnection, label) =>
  new Promise((resolve, reject) => {
    const server = createServer(onConnection);
    const fail = (error) => reject(new Error(`${label}: ${error.message}`));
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

const socketPathOf = (sockDir, id) => join(sockDir, `${id}.sock`);

const listenOn = (context, sockDir) => listenAt(socketPathOf(sockDir, context.lane.id), handle(context), `lane ${context.lane.id}`);

const closeServer = (server) => new Promise((resolve) => (server.listening ? server.close(() => resolve()) : resolve()));

const listenAll = async (listenings) => {
  const settled = await Promise.allSettled(listenings);
  const servers = settled.filter((outcome) => outcome.status === 'fulfilled').map((outcome) => outcome.value);
  const failure = settled.find((outcome) => outcome.status === 'rejected');
  if (!failure) return servers;
  await Promise.all(servers.map(closeServer));
  throw failure.reason;
};

const listenOrStopAdapter = async (listenings, adapter) => {
  try {
    return await listenAll(listenings);
  } catch (error) {
    await adapter.stop?.();
    throw error;
  }
};

const LANE_UNAVAILABLE = 'lane unavailable';

// Registered lanes come and go while the daemon runs. A lane is in `slots` from the moment it is
// admitted; `retiring` holds a lane whose socket is still being torn down, so a lane that registers
// again waits for that teardown instead of having its fresh socket unlinked by it.
const createLaneManager = ({ relay, adapter, log, sockDir, laneCap }) => {
  const slots = new Map();
  const retiring = new Map();

  const isBusy = (id) => {
    const slot = slots.get(id);
    return slot === undefined || !slot.listening || slot.context.sockets.size > 0 || !relay.isIdle(id);
  };
  const registry = createLaneRegistry({ cap: laneCap, isBusy });

  const tearDown = async (id, slot) => {
    for (const socket of slot.context.sockets) socket.destroy();
    await closeServer(await slot.ready);
    rmSync(socketPathOf(sockDir, id), { force: true });
    await adapter.forget?.(id);
    log(`evicted lane=${id}`);
  };

  const retire = (id) => {
    const slot = slots.get(id);
    slots.delete(id);
    const done = tearDown(id, slot)
      .catch((error) => log(`evict-failed lane=${id} error=${error.message}`))
      .finally(() => retiring.delete(id));
    retiring.set(id, done);
    return done;
  };

  const open = async (slot, lane, waitFor) => {
    await Promise.all(waitFor);
    const server = await listenOn(slot.context, sockDir);
    slot.listening = true;
    log(`registered lane=${lane.id} project=${lane.project} task=${lane.task}`);
    return server;
  };

  const admit = (lane, evictedId) => {
    const waitFor = [retiring.get(lane.id), evictedId === undefined ? undefined : retire(evictedId)];
    const slot = { context: { relay, log, lane, sockets: new Set() }, listening: false };
    slot.ready = open(slot, lane, waitFor);
    slots.set(lane.id, slot);
    return slot;
  };

  const forgetFailed = (id, slot, error) => {
    if (slots.get(id) === slot) {
      slots.delete(id);
      registry.remove(id);
    }
    log(`register-failed lane=${id} error=${error.message}`);
    return { refused: LANE_UNAVAILABLE };
  };

  const register = async (fields) => {
    const outcome = registry.register(fields);
    if (outcome.refused) return { refused: outcome.refused };
    const { lane } = outcome;
    const slot = outcome.added ? admit(lane, outcome.evicted) : slots.get(lane.id);
    try {
      await slot.ready;
      return { id: lane.id };
    } catch (error) {
      return forgetFailed(lane.id, slot, error);
    }
  };

  const close = async () => {
    const settled = await Promise.allSettled([...slots.values()].map((slot) => slot.ready));
    await Promise.all(retiring.values());
    for (const slot of slots.values()) for (const socket of slot.context.sockets) socket.destroy();
    const servers = settled.filter((outcome) => outcome.status === 'fulfilled').map((outcome) => outcome.value);
    await Promise.all(servers.map(closeServer));
  };

  return { register, close };
};

const staticContext = (shared, lane) => ({ ...shared, lane, sockets: new Set() });

const serveLanes = async (inputs, adapter, io, log) => {
  const { args, lanes, authority } = inputs;
  const sockDir = args['sock-dir'];
  const relay = createRelay({ adapter, authority, log, now: io.now, timers: io.timers });
  const manager = createLaneManager({ relay, adapter, log, sockDir, laneCap: io.laneCap ?? MAX_REGISTERED_LANES });
  const contexts = [...lanes.values()].map((lane) => staticContext({ relay, log }, lane));
  const control = { log, sockets: new Set(), register: manager.register };
  const listenings = [
    ...contexts.map((context) => listenOn(context, sockDir)),
    listenAt(join(sockDir, CONTROL_SOCKET), handleRegister(control), 'control'),
  ];
  const servers = await listenOrStopAdapter(listenings, adapter);
  const stopHeartbeat = relay.startHeartbeat(args['heartbeat-s']);
  log(`listening adapter=${args.adapter} lanes=${lanes.size} sock-dir=${sockDir} pid=${process.pid}`);
  // A waiting hook holds its connection for up to a day: closing drops those first, or the servers never close.
  return async () => {
    stopHeartbeat();
    relay.close();
    for (const { sockets } of [...contexts, control]) for (const socket of sockets) socket.destroy();
    await manager.close();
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
