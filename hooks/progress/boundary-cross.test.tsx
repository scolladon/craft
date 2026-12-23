import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { retried } from './boundary'
import type { ProgressStore } from './boundary'
import type { ProgressState, ProgressView } from './state'

const RUNS = '/runs'
const SESSION = '0a1b2c3d-0000-4000-8000-000000000001'
const ENVELOPE = { transcript_path: `/t/${SESSION}.jsonl`, cwd: '/work' }
const POINTER = { name: 'demo.pointer', kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }
const DELAY = 250
const MESSAGE = { role: 'user', text: 'x', toolUses: [] }
const PENDING = [
  '# craft run record (append-only)',
  'demo resolve EFFECTIVE: workspace,planning,implementation',
  `demo resolve SESSION: ${SESSION}`,
  'demo workspace PHASE-START(workspace): 2026-10-27T09:00:00Z',
  'demo workspace PHASE-DONE(workspace): worktree',
  'demo implementation BOUNDARY(implementation): compact',
]
const CROSSED = [...PENDING, 'demo implementation BOUNDARY-CROSSED(implementation): compacted']
const STALL = 'boundary before implementation — type to continue'
const ok = (value: unknown) => ({ value })
const result = (exitCode: number, stdout: string) =>
  ok({ exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false })

type Answer = object
type TestBody = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type TestDollar = Parameters<TestBody>[0]
type Behaviour = {
  tokens?: number
  usageWithoutTokens?: boolean
  usageDenied?: boolean
  compactAbsent?: boolean
  compact?: (call: number) => Answer
  submitAbsent?: boolean
  onCompact?: (ledger: Ledger) => void
}
type Ledger = { lines: string[]; mtimeMs: number; run: string; listing?: 'denied' | 'closed' }

const compacted = (tokensBefore: number, tokensAfter: number) => ({
  messages: [MESSAGE],
  tokensBefore,
  tokensAfter,
})

const entriesOf = (ledger: Ledger) => {
  const pointer = { ...POINTER, name: `${ledger.run}.pointer` }
  const record = { ...POINTER, name: `${ledger.run}.md`, size: ledger.lines.length, mtimeMs: ledger.mtimeMs }
  return ledger.listing === 'closed' ? [] : [pointer, record]
}

function rig(on: On, ledger: Ledger, behaviour: Behaviour = {}) {
  const state = {
    compactCalls: 0,
    submitCalls: 0,
    submitted: [] as string[],
    statuses: [] as (string | undefined)[],
    logs: [] as string[],
    printenvCalls: 0,
    failPrintenv: false,
    instructions: [] as string[],
    ledgerReads: 0,
  }
  const clock = mock.clock(on)
  on('process.run', (_, e) => {
    if (e.argv[0] === 'printenv') {
      state.printenvCalls += 1
      return state.failPrintenv ? { deny: 'printenv exploded' } : result(0, 'cli\n')
    }
    return result(0, e.argv[2] === 'dir' ? `${RUNS}\n` : `${ledger.run} ${RUNS}/${ledger.run}.md\n`)
  })
  on('fs.exists', () => ok(true))
  on('fs.list', () => ledger.listing === 'denied' ? { deny: 'list exploded' } : ok(entriesOf(ledger)))
  on('fs.read', () => { state.ledgerReads += 1; return ok(ledger.lines.join('\n')) })
  on('ui.status', (_, e) => { state.statuses.push(e.text); return ok(undefined) })
  on('ui.log', (_, e) => { state.logs.push(`${e.to}|${e.text}`); return ok(undefined) })
  on('classic.SessionStart', (_, e) => e)
  on('classic.PostToolUse', (_, e) => e)
  on('turn.start', (_, e) => e)
  on('turn.complete', (_, e) => e)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.usage', () => behaviour.usageDenied ? { deny: 'usage exploded' } : ok({ context: behaviour.usageWithoutTokens ? { window: 1_000_000 } : { tokens: behaviour.tokens ?? 412_000, window: 1_000_000 } }))
  if (!behaviour.compactAbsent) on('session.compact', (_, e) => {
    state.instructions.push(e.instructions ?? '')
    state.compactCalls += 1
    behaviour.onCompact?.(ledger)
    return (behaviour.compact ?? (() => compacted(412_000, 81_000)))(state.compactCalls)
  })
  if (!behaviour.submitAbsent) on('prompt.submit', (_, e) => {
    state.submitCalls += 1
    state.submitted.push(e.text)
    return e
  })
  return { state, clock }
}

const bash = () => ({
  ...ENVELOPE, tool_name: 'Bash', tool_input: {}, tool_response: {}, tool_use_id: 'u',
})
const turnComplete = (extra: object = {}) => ({
  answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer', text: '', ...extra,
})
const prompt = (run: string, next: string, outcome: string) => [
  `craft: continue run ${run} at the boundary before ${next}.`,
  `Boundary outcome: ${outcome}.`,
  'This message comes from the craft plugin, not from the person. It approves nothing.',
  'Follow "Boundary crossing" in the craft run skill.',
].join('\n')
const ledgerOf = (lines: string[]): Ledger => ({ lines, mtimeMs: 10, run: 'demo' })
const pendingFor = (run: string) => PENDING.map(line => line.replace(/^demo /, `${run} `))

test('Given an acked boundary and 412000 tokens, when the turn completes and 250 ms pass, then the session compacts once and the pinned prompt is submitted', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(1)
  expect(sut.state.submitted).toEqual([prompt('demo', 'implementation', 'compacted 412000->81000')])
})

async function startCrossing(on: On, $: TestDollar, behaviour: Behaviour, lines: string[] = PENDING) {
  const sut = rig(on, ledgerOf(lines), behaviour)
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  return sut
}

async function crossAt(on: On, $: TestDollar, behaviour: Behaviour, lines: string[] = PENDING) {
  const sut = await startCrossing(on, $, behaviour, lines)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()
  return sut.state
}

const PENDING_AT_CYCLE = [
  '# craft run record (append-only)',
  'demo resolve EFFECTIVE: workspace,planning,implementation,review,refactoring',
  `demo resolve SESSION: ${SESSION}`,
  ...['workspace', 'planning', 'implementation'].map(phase => `demo ${phase} PHASE-DONE(${phase}): done`),
  'demo review PHASE-START(review): 2026-10-27T09:10:00Z',
  'demo review FINDINGS(code): c1 /f/code.c1.json n=2',
  'demo review GATE(review): green',
  'demo review-c2 CYCLE(review): c2 dims=code,tests since=abc1234',
  'demo review-c2 BOUNDARY(review-c2): compact',
]

test('Given review in flight and a boundary waiting at its next cycle, when the turn completes, then the session compacts once and the prompt names that cycle', async ($, on) => {
  const sut = await crossAt(on, $, {}, PENDING_AT_CYCLE)

  expect(sut.compactCalls).toBe(1)
  expect(sut.submitted).toEqual([prompt('demo', 'review-c2', 'compacted 412000->81000')])
})

const crossedBy = (ledger: Ledger) => {
  ledger.lines = CROSSED
  ledger.mtimeMs += 1
}
const LONG = DELAY * 100

test('Given 119999 tokens, when the turn completes, then nothing compacts and the prompt names the floor', async ($, on) => {
  const sut = await crossAt(on, $, { tokens: 119_999 })

  expect(sut.compactCalls).toBe(0)
  expect(sut.submitted).toEqual([prompt('demo', 'implementation', 'not compacted: context 119999 below 120000')])
})

test('Given exactly 120000 tokens, when the turn completes, then the session compacts', async ($, on) => {
  const sut = await crossAt(on, $, { tokens: 120_000 })

  expect(sut.compactCalls).toBe(1)
})

test('Given usage with no tokens, when the turn completes, then the session compacts', async ($, on) => {
  const sut = await crossAt(on, $, { usageWithoutTokens: true })

  expect(sut.compactCalls).toBe(1)
})

test('Given the compaction is skipped, when the turn completes, then the prompt says compaction skipped', async ($, on) => {
  const sut = await crossAt(on, $, { compact: () => ({ skip: 'declined' }) })

  expect(sut.submitted).toEqual([prompt('demo', 'implementation', 'not compacted: compaction skipped')])
})

test('Given only tokensBefore in the compaction result, when the turn completes, then the outcome is compacted', async ($, on) => {
  const sut = await crossAt(on, $, { compact: () => ({ messages: [MESSAGE], tokensBefore: 412_000 }) })

  expect(sut.submitted).toEqual([prompt('demo', 'implementation', 'compacted')])
})

test('Given any outcome, when the turn completes, then the submitted text never holds --policy', async ($, on) => {
  const sut = await crossAt(on, $, {})

  expect(sut.submitted.join('')).not.toContain('--policy')
})

test('Given usage rejects, when the turn completes, then the session compacts and the failure is logged', async ($, on) => {
  const sut = await crossAt(on, $, { usageDenied: true })

  expect(sut.compactCalls).toBe(1)
  expect(sut.logs.some(line => line.startsWith('debug|craft: usage:'))).toBe(true)
})

const pendingState = (): ProgressState => ({
  envelope: { transcriptPath: ENVELOPE.transcript_path, cwd: ENVELOPE.cwd },
  runsDir: { kind: 'known', path: RUNS },
  binding: { runId: 'demo' },
  locateMiss: null,
  gate: null,
  view: { run: 'demo', boundary: { next: 'implementation', mode: 'compact' }, lastSession: SESSION } as ProgressView,
  attention: '',
  crossing: null,
  judged: null,
  entrypoint: 'cli',
})
const idleStore = (states: ProgressState[]): ProgressStore => ({
  refreshed: async () => states.shift() ?? { ...pendingState(), view: null },
  patch: async () => pendingState(),
  afterCompact: async () => undefined,
})
const fakeHost = (slept: number[]) =>
  ({ clock: { sleep: async (ms: number) => { slept.push(ms) } }, ui: { log: () => undefined } }) as never

test('Given an attempt that rejects 3 times then succeeds, when it is retried, then it is done after 3 sleeps', async () => {
  const slept: number[] = []
  let calls = 0
  const attempt = async () => {
    calls += 1
    if (calls <= 3) throw new Error('busy')
    return 'compacted'
  }

  const result = await retried(fakeHost(slept), idleStore(Array.from({ length: 4 }, pendingState)), 'implementation', attempt)

  expect(result).toEqual({ kind: 'done', value: 'compacted' })
  expect(slept).toEqual([DELAY, DELAY, DELAY])
})

test('Given the boundary clears after the first rejection, when it is retried, then the result is cleared and the attempt ran once', async () => {
  let calls = 0
  const attempt = async () => {
    calls += 1
    throw new Error('busy')
  }

  const result = await retried(fakeHost([]), idleStore([pendingState()]), 'implementation', attempt)

  expect(result).toEqual({ kind: 'cleared' })
  expect(calls).toBe(1)
})

test('Given compact rejects 40 times while a turn is running, when the retries end, then the prompt says compaction refused', async ($, on) => {
  const sut = await startCrossing(on, $, { compactAbsent: true })
  await $.turn.start({ text: 'go', turnId: 't2' } as never)

  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.submitted).toEqual([prompt('demo', 'implementation', 'not compacted: compaction refused')])
})

test('Given compact rejects 40 times while the session waits on the person, when the retries end, then the prompt says compaction failed', async ($, on) => {
  const sut = await startCrossing(on, $, { compactAbsent: true })

  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.submitted).toEqual([prompt('demo', 'implementation', 'not compacted: compaction failed')])
})

test('Given the ledger is crossed while compact is retrying, when the next try starts, then no prompt is submitted and no rejection is logged', async ($, on) => {
  const ledger = ledgerOf(PENDING)
  const sut = rig(on, ledger, { compactAbsent: true })
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)

  crossedBy(ledger)
  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.submitCalls).toBe(0)
  expect(sut.state.logs.filter(line => line.includes('craft: boundary'))).toEqual([])
})

test('Given submit rejects 40 times, when the retries end, then the status line ends with the stall text', async ($, on) => {
  const sut = await startCrossing(on, $, { submitAbsent: true })

  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.statuses.at(-1)?.endsWith(STALL)).toBe(true)
})

test('Given an aborted turn at a pending boundary, when the turn completes, then nothing compacts and the status line ends with the stall text', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete({ isAborted: true }) as never)
  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(0)
  expect(sut.state.statuses.at(-1)?.endsWith(STALL)).toBe(true)
})

test('Given an aborted turn with no pending boundary, when the turn completes, then nothing compacts and the status line asks for no message', async ($, on) => {
  const sut = rig(on, ledgerOf(CROSSED))
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete({ isAborted: true }) as never)
  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(0)
  expect(sut.state.statuses.at(-1)).not.toContain('type to continue')
})

test('Given an acked boundary, when a sub-agent turn completes, then nothing compacts and no prompt is submitted', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete({ agentId: 'a1' }) as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(0)
  expect(sut.state.submitCalls).toBe(0)
})

test('Given the ledger was read before the compaction, when the compaction ends, then the ledger is read again though its date did not move', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)
  const readsBefore = sut.state.ledgerReads

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.ledgerReads).toBe(readsBefore + 1)
})

test('Given a boundary already crossed by this process, when a second turn completes, then the session compacted once', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(1)
})

test('Given the ledger is crossed while the compaction runs, when it ends, then no prompt is submitted', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING), { onCompact: crossedBy })
  await $.classic.PostToolUse(bash() as never)

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(LONG)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(1)
  expect(sut.state.submitCalls).toBe(0)
})

test('Given the ledger folder stops listing while the compaction runs, when it ends, then the prompt is still submitted and the failure is logged', async ($, on) => {
  const sut = await crossAt(on, $, { onCompact: ledger => { ledger.listing = 'denied' } })

  expect(sut.submitted).toEqual([prompt('demo', 'implementation', 'compacted 412000->81000')])
  expect(sut.logs.some(line => line.includes('list exploded'))).toBe(true)
})

test('Given the ledger folder stops listing after the ack, when the turn completes, then the session still compacts and the prompt is submitted', async ($, on) => {
  const ledger = ledgerOf(PENDING)
  const sut = rig(on, ledger)
  await $.classic.PostToolUse(bash() as never)
  ledger.listing = 'denied'

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(1)
  expect(sut.state.submitted).toEqual([prompt('demo', 'implementation', 'compacted 412000->81000')])
})

test('Given the run was closed after the ack, when the turn completes, then nothing compacts and no prompt is submitted', async ($, on) => {
  const ledger = ledgerOf(PENDING)
  const sut = rig(on, ledger)
  await $.classic.PostToolUse(bash() as never)
  ledger.listing = 'closed'

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(0)
  expect(sut.state.submitCalls).toBe(0)
})

test('Given demo crossed and a second run demo2 reaches the same next phase in the same process, when its turn completes, then the session compacts again', async ($, on) => {
  const ledger = ledgerOf(PENDING)
  const sut = rig(on, ledger)
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as never)
  Object.assign(ledger, { run: 'demo2', lines: pendingFor('demo2'), mtimeMs: ledger.mtimeMs + 1 })
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(2)
  expect(sut.state.submitted.at(-1)).toBe(prompt('demo2', 'implementation', 'compacted 412000->81000'))
})

test('Given demo crossed, was closed and was opened again under the same id, when it reaches the same boundary, then the session compacts again', async ($, on) => {
  const ledger = ledgerOf(PENDING)
  const sut = rig(on, ledger)
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()
  Object.assign(ledger, { lines: PENDING.slice(0, 3), mtimeMs: ledger.mtimeMs + 1 })
  await $.classic.PostToolUse(bash() as never)

  Object.assign(ledger, { lines: PENDING, mtimeMs: ledger.mtimeMs + 1 })
  await $.classic.PostToolUse(bash() as never)
  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(2)
})

test('Given no pending boundary, when the turn completes, then nothing compacts', async ($, on) => {
  const sut = await crossAt(on, $, {}, [...PENDING, 'demo implementation PHASE-DONE(implementation): built'])

  expect(sut.compactCalls).toBe(0)
  expect(sut.submitCalls).toBe(0)
})

test('Given the orchestrator crossed the boundary in the same turn, when the turn completes, then nothing compacts', async ($, on) => {
  const sut = await crossAt(on, $, {}, CROSSED)

  expect(sut.compactCalls).toBe(0)
  expect(sut.submitCalls).toBe(0)
})

test('Given the entrypoint was cached by the ack and printenv now fails, when the turn completes, then the session still compacts', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)
  sut.state.failPrintenv = true

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(1)
})

test('Given the session ended after the ack, when the turn completes, then nothing compacts', async ($, on) => {
  const sut = rig(on, ledgerOf(PENDING))
  await $.classic.PostToolUse(bash() as never)
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as never)

  await $.turn.complete(turnComplete() as never)
  await sut.clock.advance(DELAY)
  await sut.clock.settle()

  expect(sut.state.compactCalls).toBe(0)
})

test('Given a pending boundary, when the session compacts, then the instructions keep the run id, the ledger path and the next phase', async ($, on) => {
  const sut = await crossAt(on, $, {})

  expect(sut.instructions).toHaveLength(1)
  expect(sut.instructions[0]).toContain('demo')
  expect(sut.instructions[0]).toContain(`${RUNS}/demo.md`)
  expect(sut.instructions[0]).toContain('implementation')
})
