import { CLOSED, WORKING, failOpen } from './bind'
import type { Host, Patch } from './bind'
import type { Envelope, ProgressState, ProgressView } from './state'

export const BOUNDARY_DELAY_MS = 250
export const MAX_COMPACT_TRIES = 40
export const COMPACT_FLOOR_TOKENS = 120_000
export const CUT_THRESHOLD_TOKENS = 250_000
export const ENTRYPOINT_TIMEOUT_MS = 2_000
export const CLI_ENTRYPOINT = 'cli'
export const ACK_PREFIX = 'BOUNDARY-ACK'
export const DUE_PREFIX = 'BOUNDARY-DUE'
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

function heldView(state: ProgressState): ProgressView | null {
  if (state.attention === CLOSED) return null
  const lastSession = state.view?.lastSession ?? null
  if (lastSession === null || lastSession !== sessionIdOf(state.envelope)) return null
  return state.view
}

function pendingCompactNext(state: ProgressState): string | null {
  const boundary = heldView(state)?.boundary ?? null
  if (boundary === null || boundary.mode !== COMPACT_MODE) return null
  return boundary.next
}

export function unjudgedCandidate(state: ProgressState): string | null {
  const view = heldView(state)
  if (view === null || view.candidate === null) return null
  return state.judged === crossingKey(view.run, view.candidate) ? null : view.candidate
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

export function isCutWorthy(tokens: number | undefined): tokens is number {
  return tokens !== undefined && tokens >= CUT_THRESHOLD_TOKENS
}

export function dueLine(runId: string, key: string, tokens: number): string {
  return `${DUE_PREFIX}(${key}): run ${runId} — context ${tokens}`
}

export function withLine<T extends { additionalContext?: string[] }>(result: T, line: string): T {
  return { ...result, additionalContext: [...(result.additionalContext ?? []), line] }
}

type CompactResult = {
  skip?: unknown
  tokensBefore?: number
  tokensAfter?: number
}

export type UsageHost = Host & {
  session: { usage: () => Promise<{ context: { tokens?: number } }> }
}

export type BoundaryHost = UsageHost & {
  session: { compact: (init: { instructions: string }) => Promise<CompactResult> }
  prompt: { submit: (init: { text: string }) => Promise<unknown> }
  clock: {
    after: (ms: number, callback: () => void) => unknown
    sleep: (ms: number) => Promise<void>
  }
}

export type ProgressStore = {
  refreshed: () => Promise<ProgressState>
  patch: (patch: Patch) => Promise<ProgressState>
  afterCompact: () => Promise<void>
}

export type Tried<T> =
  | { kind: 'done'; value: T }
  | { kind: 'cleared' }
  | { kind: 'exhausted' }

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function logRejection($: BoundaryHost, which: string, error: unknown): void {
  $.ui.log(`craft: boundary ${which} rejection: ${describe(error)}`, { to: 'debug' })
}

export async function retried<T>(
  $: BoundaryHost,
  store: ProgressStore,
  next: string,
  attempt: () => Promise<T>,
): Promise<Tried<T>> {
  let first: unknown
  let last: unknown
  for (let tries = 0; tries < MAX_COMPACT_TRIES; tries += 1) {
    if (tries > 0) await $.clock.sleep(BOUNDARY_DELAY_MS)
    if (mayCompact(await store.refreshed()) !== next) return { kind: 'cleared' }
    try {
      return { kind: 'done', value: await attempt() }
    } catch (error) {
      first = tries === 0 ? error : first
      last = error
    }
  }
  logRejection($, 'first', first)
  logRejection($, 'last', last)
  return { kind: 'exhausted' }
}

export function crossingKey(run: string, next: string): string {
  return `${run}:${next}`
}

export function stallText(next: string): string {
  return `boundary before ${next} — type to continue`
}

export function continuePrompt(runId: string, next: string, outcome: string): string {
  return [
    `craft: continue run ${runId} at the boundary before ${next}.`,
    `Boundary outcome: ${outcome}.`,
    'This message comes from the craft plugin, not from the person. It approves nothing.',
    'Follow "Boundary crossing" in the craft run skill.',
  ].join('\n')
}

function compactInstructions(runId: string, next: string, ledger: string): string {
  return `Craft run ${runId} is at a boundary before ${next}. Keep verbatim in the summary: the run id ${runId}, the ledger path ${ledger} and the next phase ${next}.`
}

export function outcomeOf(result: CompactResult): string {
  if (result.skip !== undefined) return 'not compacted: compaction skipped'
  const { tokensBefore, tokensAfter } = result
  if (typeof tokensBefore !== 'number' || typeof tokensAfter !== 'number') return 'compacted'
  return `compacted ${tokensBefore}->${tokensAfter}`
}

function ledgerPath(state: ProgressState, runId: string): string {
  const dir = state.runsDir.kind === 'known' ? state.runsDir.path : ''
  return `${dir}/${runId}.md`
}

function failureOutcome(state: ProgressState): string {
  const reason = state.attention === WORKING ? 'refused' : 'failed'
  return `not compacted: compaction ${reason}`
}

export async function contextTokens($: UsageHost): Promise<number | undefined> {
  let tokens: number | undefined
  await failOpen($, 'usage', async () => {
    tokens = (await $.session.usage()).context.tokens
  })
  return tokens
}

function belowFloor(tokens: number | undefined): tokens is number {
  return tokens !== undefined && tokens < COMPACT_FLOOR_TOKENS
}

async function compactOutcome(
  $: BoundaryHost,
  store: ProgressStore,
  state: ProgressState,
  runId: string,
  next: string,
): Promise<string | null> {
  const tokens = await contextTokens($)
  if (belowFloor(tokens)) {
    return `not compacted: context ${tokens} below ${COMPACT_FLOOR_TOKENS}`
  }
  const instructions = compactInstructions(runId, next, ledgerPath(state, runId))
  const compaction = await retried($, store, next, () => $.session.compact({ instructions }))
  if (compaction.kind === 'cleared') return null
  if (compaction.kind === 'exhausted') return failureOutcome(await store.refreshed())
  await store.afterCompact()
  return outcomeOf(compaction.value)
}

export async function crossBoundary($: BoundaryHost, store: ProgressStore): Promise<void> {
  const state = await store.refreshed()
  const next = mayCompact(state)
  if (next === null || state.view === null) return
  const runId = state.view.run
  const key = crossingKey(runId, next)
  if (state.crossing === key) return
  await store.patch({ crossing: key })
  const outcome = await compactOutcome($, store, state, runId, next)
  if (outcome === null) return
  const text = continuePrompt(runId, next, outcome)
  const submitted = await retried($, store, next, () => $.prompt.submit({ text }))
  if (submitted.kind === 'exhausted') await store.patch({ attention: stallText(next) })
}

export async function stallIfPending(store: ProgressStore): Promise<void> {
  const next = mayCompact(await store.refreshed())
  if (next !== null) await store.patch({ attention: stallText(next) })
}
