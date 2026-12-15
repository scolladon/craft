import { join, resolve } from 'node:path';

export const CONTROL_SOCKET = '_register.sock';
export const REGISTERED_LANE = /^p_[0-9a-f]{16}$/;

export const relayHomeOf = (env, home) =>
  env.CRAFT_RELAY_HOME ? resolve(env.CRAFT_RELAY_HOME) : join(home, '.config', 'craft-relay');
