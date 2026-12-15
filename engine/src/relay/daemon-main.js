import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createCannedAdapter } from './adapters/canned.js';
import { createSlackAdapter } from './adapters/slack.js';
import { loadConfig } from './config.js';
import { handle, handleRegister } from './connection.js';
import { CONTROL_SOCKET, laneSocketPath } from './home.js';
import { createLaneManager } from './lane-manager.js';
import { MAX_REGISTERED_LANES, parseLaneTable } from './lanes.js';
import { oneLine } from './one-line.js';
import { HEARTBEAT_S, createRelay } from './relay.js';
import { OWNER_ONLY_FILE, closeServer, listenAll, listenAt } from './sockets.js';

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
const OWNER_ONLY_DIR = 0o700;

const REGISTERED_ID_DIGITS = 16;
const REGISTERED_WORST_CASE_ID = `p_${'0'.repeat(REGISTERED_ID_DIGITS)}`;

const pathBytes = (sockDir, id) => Buffer.byteLength(laneSocketPath(sockDir, id));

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

// Logged text must never start a line of its own: heartbeat lines in the log are trusted.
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

const listenOn = (context, sockDir) => listenAt(laneSocketPath(sockDir, context.lane.id), handle(context), `lane ${context.lane.id}`);

const listenOrStopAdapter = async (listenings, adapter) => {
  try {
    return await listenAll(listenings);
  } catch (error) {
    await adapter.stop?.();
    throw error;
  }
};

const staticContext = (shared, lane) => ({ ...shared, lane, sockets: new Set() });

// A waiting hook holds its connection for up to a day: closing drops those first, or the servers never close.
const closer = ({ stopHeartbeat, relay, contexts, manager, servers, adapter }) => async () => {
  stopHeartbeat();
  relay.close();
  for (const { sockets } of contexts) for (const socket of sockets) socket.destroy();
  await manager.close();
  await Promise.all(servers.map(closeServer));
  await adapter.stop?.();
};

const serveLanes = async (inputs, adapter, io, log) => {
  const { args, lanes, authority } = inputs;
  const sockDir = args['sock-dir'];
  const relay = createRelay({ adapter, authority, log, now: io.now, timers: io.timers });
  const manager = createLaneManager({ relay, adapter, log, sockDir, laneCap: io.laneCap ?? MAX_REGISTERED_LANES, listen: (context) => listenOn(context, sockDir) });
  const contexts = [...lanes.values()].map((lane) => staticContext({ relay, log }, lane));
  const control = { log, sockets: new Set(), register: manager.register };
  const listenings = [
    ...contexts.map((context) => listenOn(context, sockDir)),
    listenAt(join(sockDir, CONTROL_SOCKET), handleRegister(control), 'control'),
  ];
  const servers = await listenOrStopAdapter(listenings, adapter);
  const stopHeartbeat = relay.startHeartbeat(args['heartbeat-s']);
  log(`listening adapter=${args.adapter} lanes=${lanes.size} sock-dir=${sockDir} pid=${process.pid}`);
  return closer({ stopHeartbeat, relay, contexts: [...contexts, control], manager, servers, adapter });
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
