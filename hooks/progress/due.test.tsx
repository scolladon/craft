import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

const RUNS = '/runs'
const LEDGER = `${RUNS}/demo.md`
const SESSION = '0a1b2c3d-0000-4000-8000-000000000001'
const ENVELOPE = { transcript_path: `/t/${SESSION}.jsonl`, cwd: '/work' }
const POINTER = { name: 'demo.pointer', kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }
const PHASES = 'workspace,design,decisions,planning,implementation,review,refactoring,validation,lessons,propose'
const DONE_BEFORE_REVIEW = ['workspace', 'design', 'decisions', 'planning', 'implementation']
const CLOSED_ROUND = [
  '# craft run record (append-only)',
  `demo resolve EFFECTIVE: ${PHASES}`,
  'demo resolve BOUNDARIES: compact before=implementation,review,validation',
  `demo resolve SESSION: ${SESSION}`,
  ...DONE_BEFORE_REVIEW.map(phase => `demo ${phase} PHASE-DONE(${phase}): done`),
  'demo review PHASE-START(review): 2026-10-27T09:00:00Z',
  'demo review FINDINGS(code): c1 /f/code.c1.json n=2',
  'demo review GATE(review): green',
]
const WAITING = [
  ...CLOSED_ROUND,
  'demo review-c2 CYCLE(review): c2 dims=code,tests since=abc1234',
  'demo review-c2 BOUNDARY(review-c2): compact',
]
const OFFER = 'BOUNDARY-DUE(review-c2): run demo — context 300000'
const ACK =
  'BOUNDARY-ACK(review-c2): run demo — craft compacts this session when this turn ends, then continues the run'
const LARGE = 300_000

const answer = (exitCode: number, stdout: string) => ({
  value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

type Run = {
  lines: string[]
  mtimeMs?: number
  listing?: 'closed'
  tokens?: number
  usage?: 'without tokens' | 'denied'
  entrypoint?: 'sdk-cli' | 'exit1'
  fromOtherHook?: object
}

const entriesOf = (run: Run) => {
  const record = { ...POINTER, name: 'demo.md', size: run.lines.length, mtimeMs: run.mtimeMs ?? 10 }
  return run.listing === 'closed' ? [] : [POINTER, record]
}

const usageOf = (run: Run) => {
  if (run.usage === 'denied') return { deny: 'usage exploded' }
  const context = run.usage === 'without tokens' ? {} : { tokens: run.tokens ?? LARGE }
  return { value: { context: { ...context, window: 1_000_000 } } }
}

function rig(on: On, run: Run) {
  const state = { usageCalls: 0, printenvCalls: 0, logs: [] as string[] }
  on('process.run', (_, e) => {
    if (e.argv[0] === 'printenv') {
      state.printenvCalls += 1
      return run.entrypoint === 'exit1' ? answer(1, '') : answer(0, `${run.entrypoint ?? 'cli'}\n`)
    }
    return answer(0, e.argv[2] === 'dir' ? `${RUNS}\n` : `demo ${LEDGER}\n`)
  })
  on('fs.exists', () => ({ value: true }))
  on('fs.list', () => ({ value: entriesOf(run) }))
  on('fs.read', () => ({ value: run.lines.join('\n') }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.log', (_, e) => { state.logs.push(`${e.to}|${e.text}`); return { value: undefined } })
  on('session.usage', () => { state.usageCalls += 1; return usageOf(run) })
  on('classic.SessionStart', (_, e) => e)
  on('classic.PostToolUse', (_, e) => ({ ...e, ...run.fromOtherHook }))
  on('turn.start', (_, e) => e)
  return state
}

const bash = (extra: object = {}) => ({
  ...ENVELOPE, tool_name: 'Bash', tool_input: {}, tool_response: {}, tool_use_id: 'u', ...extra,
})
const contextOf = (value: unknown) => (value as { additionalContext?: string[] }).additionalContext
const startup = () => ({ ...ENVELOPE, source: 'startup' })
const turnStart = () => ({ turnId: 't2', text: '' })

test('Given a closed review round and 300000 context tokens, when a main-loop Bash PostToolUse runs, then the offer is the only additional context', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual([OFFER])
})

test('Given another hook put context on the result, when the offer is added, then that context stays first', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND, fromOtherHook: { additionalContext: ['other hook'] } })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual(['other hook', OFFER])
})

test('Given a sub-agent call at the candidate, when the main-loop call follows it, then only the main-loop call gets the offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND })
  await $.classic.SessionStart(startup() as never)

  const subAgent = await $.classic.PostToolUse(bash({ agent_id: 'a1' }) as never)
  const mainLoop = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(subAgent), contextOf(mainLoop)]).toEqual([undefined, [OFFER]])
})

test('Given 249999 context tokens, when a main-loop Bash PostToolUse runs, then there is no offer and printenv is not spawned', async ($, on) => {
  const sut = rig(on, { lines: CLOSED_ROUND, tokens: 249_999 })

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.printenvCalls]).toEqual([undefined, 0])
})

test('Given exactly 250000 context tokens, when a main-loop Bash PostToolUse runs, then the offer is made', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND, tokens: 250_000 })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual(['BOUNDARY-DUE(review-c2): run demo — context 250000'])
})

test('Given usage with no token count, when a main-loop Bash PostToolUse runs, then there is no offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND, usage: 'without tokens' })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given usage is denied, when a main-loop Bash PostToolUse runs, then there is no offer and the failure is logged', async ($, on) => {
  const sut = rig(on, { lines: CLOSED_ROUND, usage: 'denied' })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
  expect(sut.logs.some(line => line.startsWith('debug|craft: usage:'))).toBe(true)
})

test('Given a continue ledger, when a main-loop Bash PostToolUse runs, then there is no offer and the context size is not read', async ($, on) => {
  const sut = rig(on, { lines: CLOSED_ROUND.filter(line => !line.includes('BOUNDARIES:')) })

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.usageCalls]).toEqual([undefined, 0])
})

test('Given a split ledger, when a main-loop Bash PostToolUse runs, then there is no offer and the context size is not read', async ($, on) => {
  const sut = rig(on, { lines: CLOSED_ROUND.map(line => line.replace('BOUNDARIES: compact', 'BOUNDARIES: split')) })

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.usageCalls]).toEqual([undefined, 0])
})

test('Given an offer was made, when a second main-loop Bash PostToolUse runs, then there is no offer and the context size was read once', async ($, on) => {
  const sut = rig(on, { lines: CLOSED_ROUND })
  await $.classic.PostToolUse(bash() as never)

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.usageCalls]).toEqual([undefined, 1])
})

test('Given a key judged at 249999 tokens, when the context grows to 300000, then there is still no offer and the size was read once', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND, tokens: 249_999 }
  const sut = rig(on, run)
  await $.classic.PostToolUse(bash() as never)
  run.tokens = LARGE

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.usageCalls]).toEqual([undefined, 1])
})

test('Given an offer was made, when the ledger grows and the main loop runs Bash again, then there is no second offer', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND }
  rig(on, run)
  await $.classic.PostToolUse(bash() as never)
  run.lines = [...CLOSED_ROUND, 'demo review NOTE: the reviewers are out']

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given an offer was made and a sub-agent ran Bash, when the main loop runs Bash again, then there is no second offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND })
  await $.classic.PostToolUse(bash() as never)
  await $.classic.PostToolUse(bash({ agent_id: 'a1' }) as never)

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given an offer was made, when the next turn runs Bash at the same position, then there is no second offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND })
  await $.classic.PostToolUse(bash() as never)
  await $.turn.start(turnStart() as never)

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given a key judged with no token count, when the count is readable again, then there is still no offer', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND, usage: 'without tokens' }
  rig(on, run)
  await $.classic.PostToolUse(bash() as never)
  run.usage = undefined

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given an offer was made, when the run closes and a run of the same id reaches the same position, then the offer is made again', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND }
  rig(on, run)
  await $.classic.PostToolUse(bash() as never)
  run.listing = 'closed'
  await $.classic.PostToolUse(bash() as never)
  await $.turn.start(turnStart() as never)
  run.listing = undefined

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual([OFFER])
})

test('Given an offer was made, when the next round closes green, then the offer names the next cycle', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND }
  rig(on, run)
  await $.classic.PostToolUse(bash() as never)
  run.lines = [...CLOSED_ROUND, 'demo review FINDINGS(code): c2 /f/code.c2.json n=1', 'demo review GATE(review): green']

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual(['BOUNDARY-DUE(review-c3): run demo — context 300000'])
})

test('Given two main-loop Bash calls at once, when both PostToolUse hooks run, then the only added line is the one offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND })
  await $.classic.SessionStart(startup() as never)

  const results = await Promise.all([
    $.classic.PostToolUse(bash() as never),
    $.classic.PostToolUse(bash() as never),
  ])

  expect([...new Set(results.flatMap(result => contextOf(result) ?? []))]).toEqual([OFFER])
})

test('Given the entrypoint is sdk-cli, when a main-loop Bash PostToolUse runs, then there is no offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND, entrypoint: 'sdk-cli' })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given printenv exits 1, when a main-loop Bash PostToolUse runs, then there is no offer', async ($, on) => {
  rig(on, { lines: CLOSED_ROUND, entrypoint: 'exit1' })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given the ledger last names another session, when a main-loop Bash PostToolUse runs, then there is no offer and the context size is not read', async ($, on) => {
  const sut = rig(on, { lines: [...CLOSED_ROUND, 'demo resolve SESSION: 0a1b2c3d-0000-4000-8000-0000000000ff'] })

  const result = await $.classic.PostToolUse(bash() as never)

  expect([contextOf(result), sut.usageCalls]).toEqual([undefined, 0])
})

test('Given the run closed after its candidate was read, when a main-loop Bash PostToolUse runs, then there is no offer', async ($, on) => {
  const run: Run = { lines: CLOSED_ROUND }
  rig(on, run)
  await $.classic.SessionStart(startup() as never)
  run.listing = 'closed'

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given a waiting boundary at a review cycle, when a main-loop Bash PostToolUse runs, then the ack is the only additional context', async ($, on) => {
  rig(on, { lines: WAITING })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual([ACK])
})
