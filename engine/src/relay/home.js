import { join, resolve } from 'node:path';

export const OWNER_ONLY_DIR = 0o700;
export const OWNER_ONLY_FILE = 0o600;
export const CONTROL_SOCKET = '_register.sock';
export const REGISTERED_LANE = /^p_[0-9a-f]{16}$/;

export const sockDirOf = (relayHome) => join(relayHome, 'sock');
export const laneSocketPath = (sockDir, id) => join(sockDir, `${id}.sock`);

export const relayHomeOf = (env, home) =>
  env.CRAFT_RELAY_HOME ? resolve(env.CRAFT_RELAY_HOME) : join(home, '.config', 'craft-relay');
