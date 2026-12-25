/**
 * `resolve-flags` — read the text that follows `RESOLVE:` on a ledger. A session wrote that
 * text, so only the modelled flags pass, as an argument list and never as shell words.
 */

import { safeLabel } from './cli-io.js';

const NO_FLAGS = 'none';
const CONFIG_FLAG = '--config';
const PAIR_FLAGS = new Set([CONFIG_FLAG, '--profile', '--skip', '--harness', '--policy', '--boundaries']);

const isModelled = ([flag, value]) => PAIR_FLAGS.has(flag) && value !== undefined && !value.startsWith('--');

const pairsOf = (tokens) =>
  Array.from({ length: Math.ceil(tokens.length / 2) }, (_, at) => tokens.slice(2 * at, 2 * at + 2));

function readPairs(tokens) {
  const pairs = pairsOf(tokens);
  if (pairs.length === 0 || !pairs.every(isModelled)) return null;
  const configs = pairs.filter(([flag]) => flag === CONFIG_FLAG);
  if (configs.length > 1) return null;
  const args = pairs.filter(([flag]) => flag !== CONFIG_FLAG).flat();
  return { ok: true, config: configs[0]?.[1] ?? null, args };
}

export function parseResolveFlags(text) {
  const trimmed = text.trim();
  if (trimmed === NO_FLAGS) return { ok: true, config: null, args: [] };
  const read = readPairs(trimmed.split(/\s+/).filter(Boolean));
  return read ?? { ok: false, reason: `the RESOLVE: line is not modelled: ${safeLabel(trimmed)}` };
}
