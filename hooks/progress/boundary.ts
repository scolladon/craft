import { failOpen } from './bind'
import type { Host } from './bind'
import type { Envelope, ProgressState } from './state'

export const BOUNDARY_DELAY_MS = 250
export const MAX_COMPACT_TRIES = 40
export const COMPACT_FLOOR_TOKENS = 120_000
export const ENTRYPOINT_TIMEOUT_MS = 2_000
export const CLI_ENTRYPOINT = 'cli'
export const ACK_PREFIX = 'BOUNDARY-ACK'
const UNREADABLE_ENTRYPOINT = 'unreadable'
const ENTRYPOINT_ENV = 'CLAUDE_CODE_ENTRYPOINT'
const COMPACT_MODE = 'compact'
const TRANSCRIPT_SUFFIX = '.jsonl'

export function sessionIdOf(envelope: Envelope | null): string | null {
  if (envelope === null) return null
  if (!envelope.transcriptPath.endsWith(TRANSCRIPT_SUFFIX)) return null
  const name = envelope.transcriptPath.slice(envelope.transcriptPath.lastIndexOf('/') + 1)
  return name.slice(0, -TRANSCRIPT_SUFFIX.length)
}

function pendingCompactNext(state: ProgressState): string | null {
  const boundary = state.view?.boundary ?? null
  if (boundary === null || boundary.mode !== COMPACT_MODE) return null
  const lastSession = state.view?.lastSession ?? null
  if (lastSession === null || lastSession !== sessionIdOf(state.envelope)) return null
  return boundary.next
}

export function mayCompact(state: ProgressState): string | null {
  if (state.entrypoint !== CLI_ENTRYPOINT) return null
  return pendingCompactNext(state)
}

export function needsEntrypoint(state: ProgressState): boolean {
  return pendingCompactNext(state) !== null && state.entrypoint === null
}

export async function entrypointOf($: Host, state: ProgressState): Promise<string> {
  if (state.entrypoint !== null) return state.entrypoint
  let value = UNREADABLE_ENTRYPOINT
  await failOpen($, 'entrypoint', async () => {
    const run = await $.process.run(['printenv', ENTRYPOINT_ENV], {
      timeoutMs: ENTRYPOINT_TIMEOUT_MS,
    })
    if (run.exitCode === 0) value = run.stdout.trim()
  })
  return value
}

export function ackLine(runId: string, next: string): string {
  return `${ACK_PREFIX}(${next}): run ${runId} — craft compacts this session when this turn ends, then continues the run`
}

export function withAck<T extends { additionalContext?: string[] }>(
  result: T,
  runId: string,
  next: string,
): T {
  return { ...result, additionalContext: [...(result.additionalContext ?? []), ackLine(runId, next)] }
}
