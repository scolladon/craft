import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

const RUNS = '/runs'
const LEDGER = `${RUNS}/demo.md`
const SESSION = '0a1b2c3d-0000-4000-8000-000000000001'
const ENVELOPE = { transcript_path: `/t/${SESSION}.jsonl`, cwd: '/work' }
const POINTER = { name: 'demo.pointer', kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }
const ENTRY = { name: 'demo.md', kind: 'file' as const, size: 100, mtimeMs: 10, isLink: false }
const PENDING = [
  '# craft run record (append-only)',
  'demo resolve EFFECTIVE: workspace,planning,implementation',
  `demo resolve SESSION: ${SESSION}`,
  'demo workspace PHASE-START(workspace): 2026-10-27T09:00:00Z',
  'demo workspace PHASE-DONE(workspace): worktree',
  'demo implementation BOUNDARY(implementation): compact',
]
const ACK =
  'BOUNDARY-ACK(implementation): run demo — craft compacts this session when this turn ends, then continues the run'
const result = (exitCode: number, stdout: string) => ({
  value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

type Entrypoint = string | 'exit1' | 'deny'
type Rig = { printenvCalls: number; logs: string[] }

function rig(on: On, ledger: string[], entrypoint: () => Entrypoint, fromOtherHook: object = {}) {
  const state: Rig = { printenvCalls: 0, logs: [] }
  on('process.run', (_, e) => {
    if (e.argv[0] === 'printenv') {
      state.printenvCalls += 1
      const kind = entrypoint()
      if (kind === 'deny') return { deny: 'printenv exploded' }
      return kind === 'exit1' ? result(1, '') : result(0, kind)
    }
    return result(0, e.argv[2] === 'dir' ? `${RUNS}\n` : `demo ${LEDGER}\n`)
  })
  on('fs.exists', () => ({ value: true }))
  on('fs.list', () => ({ value: [POINTER, ENTRY] }))
  on('fs.read', () => ({ value: ledger.join('\n') }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.log', (_, e) => { state.logs.push(`${e.to}|${e.text}`); return { value: undefined } })
  on('classic.SessionStart', (_, e) => e)
  on('classic.PostToolUse', (_, e) => ({ ...e, ...fromOtherHook }))
  return state
}

const bash = (extra: object = {}) => ({
  ...ENVELOPE, tool_name: 'Bash', tool_input: {}, tool_response: {}, tool_use_id: 'u', ...extra,
})

test('Given a pending compact boundary, the matching session and entrypoint cli, when a main-loop Bash PostToolUse runs, then the ack is the only additional context', async ($, on) => {
  rig(on, PENDING, () => 'cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect((result as { additionalContext?: string[] }).additionalContext).toEqual([ACK])
})

const contextOf = (value: unknown) => (value as { additionalContext?: string[] }).additionalContext
const swap = (from: string, to: string) => PENDING.map(line => line.replace(from, to))

test('Given another hook put context on the result, when a main-loop Bash PostToolUse runs, then that context is kept and the ack follows it', async ($, on) => {
  rig(on, PENDING, () => 'cli\n', { additionalContext: ['other hook'] })

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toEqual(['other hook', ACK])
})

test('Given a split boundary, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, swap('): compact', '): split'), () => 'cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given no pending boundary, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, [...PENDING, 'demo implementation PHASE-DONE(implementation): built'], () => 'cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given the ledger names another session, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, swap(`SESSION: ${SESSION}`, 'SESSION: 0a1b2c3d-0000-4000-8000-0000000000ff'), () => 'cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given the ledger names no session, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, PENDING.filter(line => !line.includes('SESSION:')), () => 'cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given the entrypoint is sdk-cli, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, PENDING, () => 'sdk-cli\n')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given printenv exits 1, when a main-loop Bash PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, PENDING, () => 'exit1')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given printenv is denied, when a main-loop Bash PostToolUse runs, then there is no ack, the result is returned and the failure is logged', async ($, on) => {
  const sut = rig(on, PENDING, () => 'deny')

  const result = await $.classic.PostToolUse(bash() as never)

  expect(contextOf(result)).toBeUndefined()
  expect(sut.logs.some(line => line.startsWith('debug|craft: entrypoint:'))).toBe(true)
})

test('Given a sub-agent Bash call, when the PostToolUse runs, then there is no ack', async ($, on) => {
  rig(on, PENDING, () => 'cli\n')
  await $.classic.SessionStart({ ...ENVELOPE, source: 'startup' } as never)

  const result = await $.classic.PostToolUse(bash({ agent_id: 'a1' }) as never)

  expect(contextOf(result)).toBeUndefined()
})

test('Given a run with no pending compact boundary, when a main-loop Bash PostToolUse runs, then printenv is not spawned', async ($, on) => {
  const sut = rig(on, [...PENDING, 'demo implementation PHASE-DONE(implementation): built'], () => 'cli\n')

  await $.classic.PostToolUse(bash() as never)

  expect(sut.printenvCalls).toBe(0)
})

test('Given two acked main-loop Bash PostToolUse calls, when both run, then printenv is spawned once', async ($, on) => {
  const sut = rig(on, PENDING, () => 'cli\n')

  await $.classic.PostToolUse(bash() as never)
  const result = await $.classic.PostToolUse(bash() as never)

  expect(sut.printenvCalls).toBe(1)
  expect(contextOf(result)).toEqual([ACK])
})

test('Given the entrypoint read failed, when a second main-loop Bash PostToolUse runs, then printenv is not spawned again', async ($, on) => {
  const sut = rig(on, PENDING, () => 'deny')

  await $.classic.PostToolUse(bash() as never)
  const result = await $.classic.PostToolUse(bash() as never)

  expect(sut.printenvCalls).toBe(1)
  expect(contextOf(result)).toBeUndefined()
})
