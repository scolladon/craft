import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { connect as netConnect } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLaneTable } from './lanes.js';

export const HOOK_TIMEOUT_S = 86400;
export const DEFAULT_HOOK_PATH = fileURLToPath(new URL('../../bin/relay-hook.js', import.meta.url));

const SESSIONS_DIR_MODE = 0o700;
const SETTINGS_FILE_MODE = 0o600;
const STAGING_PREFIX = '.staging-';
const LIVENESS_TIMEOUT_MS = 1000;
const REFUSED_EXIT = 2;
const UNQUOTABLE = /["$`\\\p{Cc}]/u;
const DRIVER_STATE_FLAG = '--driver-state';
const DRIVER_STATE_HASH_HEX_DIGITS = 16;
const SETTINGS_SUFFIX = '.settings.json';
const USAGE = `usage: relay-session <lane> [${DRIVER_STATE_FLAG} <dir>]`;

class Refusal extends Error {}

export const relayHomeOf = (env, home) =>
  env.CRAFT_RELAY_HOME ? resolve(env.CRAFT_RELAY_HOME) : join(home, '.config', 'craft-relay');

export const hookPathProblem = (path) =>
  UNQUOTABLE.test(path) ? 'hook path holds a character the settings cannot quote' : null;

export const buildSettings = ({ socketPath, hookPath, driverState }) => ({
  env: driverState === undefined ? { RELAY_SOCKET: socketPath } : { RELAY_SOCKET: socketPath, CRAFT_DRIVER_STATE: driverState },
  hooks: {
    PreToolUse: [
      { matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: `"${hookPath}"`, timeout: HOOK_TIMEOUT_S }] },
    ],
  },
});

const readLaneTable = (relayHome) => {
  let text;
  try {
    text = readFileSync(join(relayHome, 'lanes'), 'utf8');
  } catch (error) {
    throw new Refusal(`lane table unreadable: ${error.message}`);
  }
  try {
    return parseLaneTable(text);
  } catch (error) {
    throw new Refusal(error.message);
  }
};

const requireLane = (relayHome, id) => {
  if (!readLaneTable(relayHome).has(id)) throw new Refusal(`lane ${id} is not in the lane table`);
};

const isLive = (connect, path, timeoutMs) =>
  new Promise((settleLiveness) => {
    const probe = connect(path);
    let timer;
    let settled = false;
    const settle = (live) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      probe.destroy();
      settleLiveness(live);
    };
    timer = setTimeout(() => settle(false), timeoutMs);
    probe.once('connect', () => settle(true));
    probe.once('error', () => settle(false));
  });

const probeSocket = async (connect, socketPath, id, timeoutMs) => {
  if (!(await isLive(connect, socketPath, timeoutMs))) {
    throw new Refusal(`lane ${id} has no live socket: start the relay first`);
  }
};

const settingsFileName = (id, driverState) => {
  if (driverState === undefined) return `${id}${SETTINGS_SUFFIX}`;
  const digest = createHash('sha256').update(driverState).digest('hex').slice(0, DRIVER_STATE_HASH_HEX_DIGITS);
  return `${id}.${digest}${SETTINGS_SUFFIX}`;
};

const parseArgv = (argv) => {
  const [id, flag, driverState] = argv;
  if (argv.length === 1) return { id, driverState: undefined };
  if (argv.length === 3 && flag === DRIVER_STATE_FLAG && driverState !== '') return { id, driverState };
  throw new Refusal(USAGE);
};

const writeSettings = (relayHome, fileName, settings) => {
  const dir = join(relayHome, 'sessions');
  const file = join(dir, fileName);
  mkdirSync(dir, { recursive: true, mode: SESSIONS_DIR_MODE });
  chmodSync(dir, SESSIONS_DIR_MODE);
  // Written inside a fresh private directory, then moved into place: nothing planted beforehand
  // can be written through, and the move replaces a symlink at the destination instead of following it.
  const staging = mkdtempSync(join(dir, STAGING_PREFIX));
  try {
    const staged = join(staging, 'settings.json');
    writeFileSync(staged, JSON.stringify(settings), { mode: SETTINGS_FILE_MODE });
    renameSync(staged, file);
  } finally {
    rmSync(staging, { recursive: true });
  }
  return file;
};

const session = async (argv, io, deps) => {
  const { hookPath = DEFAULT_HOOK_PATH, home = homedir(), connect = netConnect, probeTimeoutMs = LIVENESS_TIMEOUT_MS } = deps;
  const { id, driverState } = parseArgv(argv);
  const relayHome = relayHomeOf(io.env, home);
  requireLane(relayHome, id);
  const problem = hookPathProblem(hookPath);
  if (problem) throw new Refusal(problem);
  const socketPath = join(relayHome, 'sock', `${id}.sock`);
  await probeSocket(connect, socketPath, id, probeTimeoutMs);
  const settings = buildSettings({ socketPath, hookPath, driverState });
  io.stdout.write(`${writeSettings(relayHome, settingsFileName(id, driverState), settings)}\n`);
};

export const main = async (argv, io, deps = {}) => {
  try {
    await session(argv, io, deps);
    return 0;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    io.stderr.write(`relay-session: refused: ${error.message}\n`);
    return REFUSED_EXIT;
  }
};
