import { gitGuardPredicate } from './git-guard-predicate.js';

const SHELL_TOOL = 'bash';
const REASON_UNREADABLE_CALL =
  'craft: guard could not read the shell call (`command` must be a non-empty string) — denied fail-closed';

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function isOtherTool(tool) {
  return isNonEmptyString(tool) && tool !== SHELL_TOOL;
}

/**
 * Judges opencode's `tool.execute.before(input, output)` event.
 * Live-pinned against opencode 1.18.3 and 1.19.6: `input` carries the tool name and ids, never the
 * args; the command lives in `output.args.command`. The hook fires before opencode validates the
 * args, so an unreadable shell call reaches this function and is refused.
 * @param {{ tool?: string, sessionID?: string, callID?: string }} [input]
 * @param {{ args?: { command?: unknown } }} [output]
 * @param {(command: string) => { block: boolean, reason?: string }} [guard]
 * @returns {{ block: boolean, reason?: string }}
 */
export function decideGuard(input, output, guard = gitGuardPredicate) {
  const command = output?.args?.command;
  if (isNonEmptyString(command)) return guard(command);
  return isOtherTool(input?.tool) ? { block: false } : { block: true, reason: REASON_UNREADABLE_CALL };
}
