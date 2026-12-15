import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { shortTempDir } from './helpers/short-temp.js'

const RELAY_SH = fileURLToPath(
  new URL('../../../scripts/relay.sh', import.meta.url)
)
const DAEMON_FLAGS = ['--adapter', 'canned', '--canned-delay-s', '1']
const LANES = 'a craft task\nb craft t2\n'
const NOTE =
  'relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session\n'
const USAGE_LINE =
  'usage: relay.sh start [daemon flags...] | stop | status | session <lane> [--driver-state <dir>] [--] [claude args...]\n'
const MISPLACED_LINE =
  'relay: --driver-state goes right after the lane, its directory as the next word\n'
const QUESTION = { question: 'Pick?', options: ['A'], multiSelect: false }
// Sends one ask for the key in argv and leaves once the daemon answers or closes the socket.
const ASK_SCRIPT = `
const { connect } = require('node:net')
const [path, key] = process.argv.slice(1)
const request = { op: 'ask', key, kind: 'question', body: { questions: [${JSON.stringify(QUESTION)}] } }
const socket = connect(path, () => socket.write(JSON.stringify(request) + '\\n'))
socket.on('data', () => socket.destroy())
socket.on('close', () => process.exit(0))
`

describe('relay.sh', () => {
  let root
  let home
  let env
  let argvFile
  let envFile

  const run = args =>
    spawnSync('bash', [RELAY_SH, ...args], {
      env,
      encoding: 'utf8',
      timeout: 30000,
    })
  const pidFile = () => join(home, 'state', 'daemon.pid')
  const recordedPid = () => Number(readFileSync(pidFile(), 'utf8').trim())
  const isAlive = pid => {
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      if (error.code === 'ESRCH') return false
      throw error
    }
  }
  const writeLanes = content => {
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, 'lanes'), content)
  }
  const claudeEnv = () => readFileSync(envFile, 'utf8')
  const claudeHasDriverState = () =>
    /^CRAFT_DRIVER_STATE=/m.test(claudeEnv())
  const stateDir = name => {
    const dir = join(root, name)
    mkdirSync(dir)
    return dir
  }
  const drivenSettingsFile = dir =>
    join(
      home,
      'sessions',
      `a.${createHash('sha256').update(dir).digest('hex').slice(0, 16)}.settings.json`
    )
  const readSettings = file => JSON.parse(readFileSync(file, 'utf8'))
  const claudeArgv = () => readFileSync(argvFile, 'utf8').trimEnd().split('\n')
  const sockOf = lane => join(home, 'sock', `${lane}.sock`)
  const ask = (lane, key) =>
    spawnSync('node', ['-e', ASK_SCRIPT, sockOf(lane), key], {
      encoding: 'utf8',
      timeout: 30000,
    })
  const untilLogged = pattern => {
    const log = join(home, 'state', 'relay.log')
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      if (existsSync(log) && pattern.test(readFileSync(log, 'utf8'))) return true
      spawnSync('sleep', ['0.1'])
    }
    return false
  }
  // A process that is not the daemon but whose command line is the one given.
  const impostor = (commandLine, prelude = '') =>
    spawn('bash', ['-c', `${prelude}exec -a "${commandLine}" sleep 30`], {
      stdio: 'ignore',
    })
  const daemonCommandLine = () =>
    `node x/relay-daemon.js --lanes ${join(home, 'lanes')} --sock-dir ${join(home, 'sock')} --state ${join(home, 'state')}`
  const untilCommandLine = (pid, wanted) => {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      const shown = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
      if (shown.stdout.includes(wanted)) return true
      spawnSync('sleep', ['0.1'])
    }
    return false
  }
  const waitUntilDead = pid => {
    const deadline = Date.now() + 10000
    while (isAlive(pid) && Date.now() < deadline) {
      spawnSync('sleep', ['0.1'])
    }
    return !isAlive(pid)
  }

  beforeEach(() => {
    root = shortTempDir()
    home = join(root, 'h')
    argvFile = join(root, 'argv.txt')
    envFile = join(root, 'claude-env.txt')
    mkdirSync(join(root, 'bin'))
    const stub = join(root, 'bin', 'claude')
    writeFileSync(
      stub,
      '#!/bin/bash\nprintf \'%s\\n\' "$@" > "$CLAUDE_ARGV"\nenv > "$CLAUDE_ENV"\n'
    )
    chmodSync(stub, 0o755)
    env = {
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      HOME: root,
      CRAFT_RELAY_HOME: home,
      CLAUDE_ARGV: argvFile,
      CLAUDE_ENV: envFile,
    }
  })

  afterEach(() => {
    run(['stop'])
    if (existsSync(pidFile())) {
      const pid = recordedPid()
      try {
        process.kill(pid, 'SIGKILL')
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }
    rmSync(root, { recursive: true, force: true })
  })

  describe('start', () => {
    it('Given a lane table and the canned adapter, When relay.sh start runs, Then it exits 0 once both lane sockets exist and records a live pid', () => {
      // Arrange
      writeLanes(LANES)

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.ok(statSync(join(home, 'sock', 'a.sock')).isSocket())
      assert.ok(statSync(join(home, 'sock', 'b.sock')).isSocket())
      assert.ok(statSync(join(home, 'sock', '_register.sock')).isSocket())
      assert.ok(isAlive(recordedPid()))
      assert.match(result.stdout, /relay: started \(pid \d+\)/)
    })

    it('Given a running relay, When relay.sh start runs again, Then it refuses with exit 1 and the first daemon keeps running', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const firstPid = recordedPid()

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stderr, /relay: already running \(pid \d+\)/)
      assert.equal(recordedPid(), firstPid)
      assert.ok(isAlive(firstPid))
    })

    it('Given no lane table, When relay.sh start runs, Then it exits 0 once the control socket exists and records a live pid', () => {
      // Arrange
      mkdirSync(home, { recursive: true })

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, /relay: started \(pid \d+\)/)
      assert.ok(statSync(join(home, 'sock', '_register.sock')).isSocket())
      assert.ok(isAlive(recordedPid()))
    })

    it('Given an empty lanes file, When relay.sh start runs, Then it exits 1 with the daemon refusal', () => {
      // Arrange
      writeLanes('')

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stderr, /lane table refused: no rows/)
    })

    it('Given a lane table the daemon refuses, When relay.sh start runs, Then it exits 1, prints the daemon refusal and leaves no pid file', () => {
      // Arrange
      writeLanes('a p\n')

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stderr, /relay: failed to start/)
      assert.match(
        result.stderr,
        /relay: refused to start: lane table refused: row needs 3 fields: a p/
      )
      assert.equal(existsSync(pidFile()), false)
    })

    it('Given a pid file holding non-digits, When relay.sh start runs, Then it treats the file as stale and starts', () => {
      // Arrange
      writeLanes(LANES)
      mkdirSync(join(home, 'state'), { recursive: true })
      writeFileSync(pidFile(), 'not-a-pid\n')

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.ok(isAlive(recordedPid()))
    })
  })

  describe('stop', () => {
    it('Given a running relay, When relay.sh stop runs, Then the daemon exits, its sockets are gone and the pid file is removed', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const pid = recordedPid()

      // Act
      const result = run(['stop'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, /relay: stopped/)
      assert.ok(waitUntilDead(pid))
      assert.equal(existsSync(join(home, 'sock', 'a.sock')), false)
      assert.equal(existsSync(pidFile()), false)
    })

    it('Given no pid file, When relay.sh stop runs, Then it reports not running and exits 0', () => {
      // Arrange
      writeLanes(LANES)

      // Act
      const result = run(['stop'])

      // Assert
      assert.equal(result.status, 0)
      assert.match(result.stdout, /relay: not running/)
    })

    it('Given a pid file naming a dead process, When relay.sh stop runs, Then it removes the file with a message and exits 0', () => {
      // Arrange
      mkdirSync(join(home, 'state'), { recursive: true })
      const dead = spawnSync('true')
      writeFileSync(pidFile(), `${dead.pid}\n`)

      // Act
      const result = run(['stop'])

      // Assert
      assert.equal(result.status, 0)
      assert.match(result.stdout, /relay: removed a stale pid file/)
      assert.equal(existsSync(pidFile()), false)
    })

    it('Given a pid file naming a live process that is not the relay, When relay.sh stop runs, Then that process is not signalled and the pid file is removed', () => {
      // Arrange
      mkdirSync(join(home, 'state'), { recursive: true })
      const bystander = spawn('sleep', ['30'], { stdio: 'ignore' })
      try {
        writeFileSync(pidFile(), `${bystander.pid}\n`)

        // Act
        const result = run(['stop'])

        // Assert
        assert.equal(result.status, 0)
        assert.match(result.stdout, /relay: removed a stale pid file/)
        assert.equal(existsSync(pidFile()), false)
        assert.ok(isAlive(bystander.pid))
      } finally {
        bystander.kill('SIGKILL')
      }
    })

    it('Given a client still waiting for its answer, When relay.sh stop runs, Then the daemon exits, the client sees the close and the pid file is removed', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', '--adapter', 'canned', '--canned-delay-s', '600'])
      const pid = recordedPid()
      const waiting = spawn('node', ['-e', ASK_SCRIPT, sockOf('a'), 'sid:waiting'], {
        stdio: 'ignore',
      })
      const closed = new Promise(resolve =>
        waiting.once('exit', (code, signal) => resolve({ code, signal }))
      )
      try {
        assert.ok(untilLogged(/ post key=sid:waiting /))

        // Act
        const result = run(['stop'])

        // Assert
        assert.equal(result.status, 0, result.stderr)
        assert.match(result.stdout, /relay: stopped/)
        assert.ok(waitUntilDead(pid))
        assert.equal(existsSync(pidFile()), false)
        return closed.then(exit => assert.deepEqual(exit, { code: 0, signal: null }))
      } finally {
        if (waiting.exitCode === null) setTimeout(() => waiting.kill('SIGKILL'), 5000).unref()
      }
    })

    it('Given a daemon that outlives the stop wait, When relay.sh stop runs, Then it exits 1, says it is still running and keeps the pid file', () => {
      // Arrange
      writeLanes(LANES)
      mkdirSync(join(home, 'state'), { recursive: true })
      const stubborn = impostor(daemonCommandLine(), "trap '' TERM; ")
      try {
        writeFileSync(pidFile(), `${stubborn.pid}\n`)
        assert.ok(untilCommandLine(stubborn.pid, 'relay-daemon.js'))

        // Act
        const result = run(['stop'])

        // Assert
        assert.equal(result.status, 1)
        assert.match(result.stderr, new RegExp(`relay: still running \\(pid ${stubborn.pid}\\)`))
        assert.equal(recordedPid(), stubborn.pid)
        assert.ok(isAlive(stubborn.pid))
      } finally {
        stubborn.kill('SIGKILL')
        rmSync(pidFile(), { force: true })
      }
    })

    it('Given a live process whose command line names relay-daemon.js for another relay home, When relay.sh stop runs, Then it is not signalled and the pid file is removed', () => {
      // Arrange
      mkdirSync(join(home, 'state'), { recursive: true })
      const bystander = impostor('vim /elsewhere/relay-daemon.js --lanes /other/lanes')
      try {
        writeFileSync(pidFile(), `${bystander.pid}\n`)
        assert.ok(untilCommandLine(bystander.pid, 'relay-daemon.js'))

        // Act
        const result = run(['stop'])

        // Assert
        assert.equal(result.status, 0)
        assert.match(result.stdout, /relay: removed a stale pid file/)
        assert.ok(isAlive(bystander.pid))
      } finally {
        bystander.kill('SIGKILL')
      }
    })

    it('Given a pid file holding non-digits, When relay.sh stop runs, Then it removes the file and signals nothing', () => {
      // Arrange
      mkdirSync(join(home, 'state'), { recursive: true })
      writeFileSync(pidFile(), '1 2\n')

      // Act
      const result = run(['stop'])

      // Assert
      assert.equal(result.status, 0)
      assert.match(result.stdout, /relay: removed a stale pid file/)
      assert.equal(existsSync(pidFile()), false)
    })
  })

  describe('status', () => {
    it('Given a running relay, When relay.sh status runs, Then it exits 0 and prints the listening line', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const pid = recordedPid()

      // Act
      const result = run(['status'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, new RegExp(`relay: running \\(pid ${pid}\\)`))
      assert.match(result.stdout, / listening adapter=canned lanes=2 /)
    })

    it('Given request keys holding the words listening and heartbeat, When relay.sh status runs, Then it prints the daemon listening line and nothing built from a key', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', '--adapter', 'canned', '--canned-delay-s', '0'])
      ask('a', 'k heartbeat open=999 FORGED')
      ask('a', 'k2 listening adapter=FORGED lanes=9')
      assert.ok(untilLogged(/key=k2 listening adapter=FORGED/))

      // Act
      const result = run(['status'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, / listening adapter=canned lanes=2 /)
      assert.equal(result.stdout.includes('FORGED'), false, result.stdout)
    })

    it('Given no relay, When relay.sh status runs, Then it exits 1 with not running', () => {
      // Arrange
      writeLanes(LANES)

      // Act
      const result = run(['status'])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stdout, /relay: not running/)
    })

    it('Given a stale pid file, When relay.sh status runs, Then it exits 1 with not running', () => {
      // Arrange
      mkdirSync(join(home, 'state'), { recursive: true })
      writeFileSync(pidFile(), `${spawnSync('true').pid}\n`)

      // Act
      const result = run(['status'])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stdout, /relay: not running/)
    })
  })

  describe('session', () => {
    it('Given a running relay and a stub claude on PATH, When relay.sh session a runs with extra args, Then claude gets --bg, --setting-sources user, --settings and the extra args, and the settings file is mode 0600 and holds lane a\'s socket', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])

      // Act
      const result = run(['session', 'a', '--', '-p', 'hi'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      const settingsFile = join(home, 'sessions', 'a.settings.json')
      const argv = readFileSync(argvFile, 'utf8').trimEnd().split('\n')
      assert.deepEqual(argv, [
        '--bg',
        '--setting-sources',
        'user',
        '--settings',
        settingsFile,
        '-p',
        'hi',
      ])
      assert.equal(statSync(settingsFile).mode & 0o777, 0o600)
      const settings = JSON.parse(readFileSync(settingsFile, 'utf8'))
      assert.equal(settings.env.RELAY_SOCKET, join(home, 'sock', 'a.sock'))
      assert.equal(settings.hooks.PreToolUse.length, 1)
      assert.equal(settings.hooks.PreToolUse[0].matcher, 'AskUserQuestion')
      assert.equal(settings.hooks.PreToolUse[0].hooks[0].timeout, 86400)
    })

    it('Given a running relay and a driver state dir, When relay.sh session a runs with --driver-state and extra args, Then claude gets the driven settings file, the settings env holds the dir, and claude sees no CRAFT_DRIVER_STATE', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const dir = stateDir('ds')

      // Act
      const result = run(['session', 'a', '--driver-state', dir, '--', '-p', 'hi'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stderr, '')
      const settingsFile = drivenSettingsFile(dir)
      assert.deepEqual(claudeArgv(), [
        '--bg',
        '--setting-sources',
        'user',
        '--settings',
        settingsFile,
        '-p',
        'hi',
      ])
      assert.equal(statSync(settingsFile).mode & 0o777, 0o600)
      const settings = readSettings(settingsFile)
      assert.deepEqual(settings.env, {
        RELAY_SOCKET: sockOf('a'),
        CRAFT_DRIVER_STATE: dir,
      })
      assert.deepEqual(Object.keys(settings), ['env', 'hooks'])
      assert.equal(settings.hooks.PreToolUse.length, 1)
      assert.equal(claudeHasDriverState(), false)
    })

    it('Given a running relay and a driver state dir, When relay.sh session a runs with --driver-state, Then the launcher prints nothing on stdout', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const dir = stateDir('ds')

      // Act
      const result = run(['session', 'a', '--driver-state', dir, '--', '-p', 'hi'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stdout, '')
    })

    it('Given a driver state dir and no -- separator, When relay.sh session a --driver-state <dir> -p hi runs, Then claude gets the same argv as with the separator', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const dir = stateDir('ds')

      // Act
      const result = run(['session', 'a', '--driver-state', dir, '-p', 'hi'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(claudeArgv(), [
        '--bg',
        '--setting-sources',
        'user',
        '--settings',
        drivenSettingsFile(dir),
        '-p',
        'hi',
      ])
    })

    it('Given CRAFT_DRIVER_STATE set in the caller env and --driver-state given, When relay.sh session a runs, Then the settings hold the flag\'s dir, nothing is printed and claude sees no CRAFT_DRIVER_STATE', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const envDir = stateDir('b')
      const flagDir = stateDir('a-dir')
      env.CRAFT_DRIVER_STATE = envDir

      // Act
      const result = run(['session', 'a', '--driver-state', flagDir])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stderr, '')
      assert.equal(claudeArgv()[4], drivenSettingsFile(flagDir))
      assert.equal(
        readSettings(drivenSettingsFile(flagDir)).env.CRAFT_DRIVER_STATE,
        flagDir
      )
      assert.equal(existsSync(drivenSettingsFile(envDir)), false)
      assert.equal(claudeHasDriverState(), false)
    })

    it('Given CRAFT_DRIVER_STATE set but empty in the caller env, When relay.sh session a runs, Then nothing is printed, the launch is undriven and claude sees no CRAFT_DRIVER_STATE', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      env.CRAFT_DRIVER_STATE = ''

      // Act
      const result = run(['session', 'a'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stderr, '')
      assert.equal(claudeHasDriverState(), false)
      const settings = readSettings(join(home, 'sessions', 'a.settings.json'))
      assert.deepEqual(Object.keys(settings.env), ['RELAY_SOCKET'])
    })

    for (const [word, buildArgs, buildStderr] of [
      [
        'an empty driver state',
        () => ['session', 'a', '--driver-state', ''],
        () => 'relay: --driver-state needs a directory\n',
      ],
      [
        'a relative driver state',
        () => ['session', 'a', '--driver-state', 'rel/dir'],
        () =>
          'driver-state: CRAFT_DRIVER_STATE is not an absolute path: rel/dir\n',
      ],
      [
        'a missing driver state dir',
        () => ['session', 'a', '--driver-state', join(root, 'nope')],
        () =>
          `driver-state: CRAFT_DRIVER_STATE does not exist: ${join(root, 'nope')}\n`,
      ],
      [
        'a driver state that is a regular file',
        () => {
          writeFileSync(join(root, 'plain'), '')
          return ['session', 'a', '--driver-state', join(root, 'plain')]
        },
        () =>
          `driver-state: CRAFT_DRIVER_STATE is not a directory: ${join(root, 'plain')}\n`,
      ],
    ]) {
      it(`Given ${word}, When relay.sh session runs, Then it exits 2 with the refusal line, writes no settings file and claude is never run`, () => {
        // Arrange
        writeLanes(LANES)
        run(['start', ...DAEMON_FLAGS])
        const args = buildArgs()

        // Act
        const result = run(args)

        // Assert
        assert.equal(result.status, 2)
        assert.equal(result.stderr, buildStderr())
        assert.equal(existsSync(join(home, 'sessions')), false)
        assert.equal(existsSync(argvFile), false)
      })
    }

    it('Given a driver state dir without write permission, When relay.sh session runs, Then it exits 2 with driver-state\'s not-writable line, writes no settings file and claude is never run', { skip: process.getuid() === 0 }, () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const dir = stateDir('ro')
      chmodSync(dir, 0o500)

      try {
        // Act
        const result = run(['session', 'a', '--driver-state', dir])

        // Assert
        assert.equal(result.status, 2)
        assert.ok(
          result.stderr.startsWith(
            `driver-state: CRAFT_DRIVER_STATE is not writable: ${dir}: `
          ),
          result.stderr
        )
        assert.equal(result.stderr.endsWith('\n'), true)
        assert.equal(result.stderr.trimEnd().split('\n').length, 1)
        assert.equal(existsSync(join(home, 'sessions')), false)
        assert.equal(existsSync(argvFile), false)
      } finally {
        chmodSync(dir, 0o700)
      }
    })

    it('Given CRAFT_DRIVER_STATE set in the caller env and no --driver-state, When relay.sh session a runs, Then it prints the drop note once, launches undriven and claude sees no CRAFT_DRIVER_STATE', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      env.CRAFT_DRIVER_STATE = stateDir('inherited')

      // Act
      const result = run(['session', 'a'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stderr, NOTE)
      assert.equal(existsSync(argvFile), true)
      assert.deepEqual(readdirSync(join(home, 'sessions')), ['a.settings.json'])
      const settings = readSettings(join(home, 'sessions', 'a.settings.json'))
      assert.deepEqual(Object.keys(settings.env), ['RELAY_SOCKET'])
      assert.equal(claudeHasDriverState(), false)
    })

    it('Given CRAFT_DRIVER_STATE set in the caller env and a forbidden --settings argument, When relay.sh session a runs, Then it exits 2 and prints the refusal line alone', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      env.CRAFT_DRIVER_STATE = stateDir('inherited')

      // Act
      const result = run(['session', 'a', '--', '--settings', 'other.json'])

      // Assert
      assert.equal(result.status, 2)
      assert.equal(
        result.stderr,
        'relay: session arguments may not set --settings or --setting-sources\n'
      )
      assert.equal(existsSync(join(home, 'sessions')), false)
      assert.equal(existsSync(argvFile), false)
    })

    for (const [word, buildArgs, expected] of [
      [
        '--driver-state with no value',
        () => ['session', 'a', '--driver-state'],
        USAGE_LINE,
      ],
      [
        '--driver-state after the separator',
        () => ['session', 'a', '--', '--driver-state', stateDir('ds')],
        MISPLACED_LINE,
      ],
      [
        '--driver-state=<dir> right after the lane',
        () => ['session', 'a', '--driver-state=/x'],
        MISPLACED_LINE,
      ],
      [
        '--driver-state=<dir> among claude args',
        () => ['session', 'a', '--', '-p', 'hi', '--driver-state=/x'],
        MISPLACED_LINE,
      ],
      [
        '--driver-state given twice',
        () => {
          const dir = stateDir('ds')
          return ['session', 'a', '--driver-state', dir, '--driver-state', dir]
        },
        MISPLACED_LINE,
      ],
    ]) {
      it(`Given ${word}, When relay.sh session runs, Then it exits 2 with the refusal line, writes no settings file and claude is never run`, () => {
        // Arrange
        writeLanes(LANES)
        run(['start', ...DAEMON_FLAGS])
        const args = buildArgs()

        // Act
        const result = run(args)

        // Assert
        assert.equal(result.status, 2)
        assert.equal(result.stderr, expected)
        assert.equal(existsSync(join(home, 'sessions')), false)
        assert.equal(existsSync(argvFile), false)
      })
    }

    it('Given a lane missing from the table, When relay.sh session runs, Then it exits 2 and claude is never run', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])

      // Act
      const result = run(['session', 'zz'])

      // Assert
      assert.equal(result.status, 2)
      assert.match(result.stderr, /relay-session: refused/)
      assert.equal(existsSync(argvFile), false)
    })

    it('Given no lane argument, When relay.sh session runs, Then it prints usage, exits 2 and claude is never run', () => {
      // Arrange
      writeLanes(LANES)

      // Act
      const result = run(['session'])

      // Assert
      assert.equal(result.status, 2)
      assert.match(result.stderr, /usage: relay\.sh/)
      assert.equal(existsSync(argvFile), false)
    })

    const forbiddenArgs = [
      ['--setting-sources', 'project'],
      ['--setting-sources=user,project'],
      ['--settings', 'other.json'],
      ['--settings=other.json'],
    ]

    for (const forbidden of forbiddenArgs) {
      it(`Given the caller argument ${forbidden[0]}, When relay.sh session runs, Then it exits 2, writes no settings file and claude is never run`, () => {
        // Arrange
        writeLanes(LANES)
        run(['start', ...DAEMON_FLAGS])

        // Act
        const result = run(['session', 'a', '--', '-p', 'hi', ...forbidden])

        // Assert
        assert.equal(result.status, 2)
        assert.match(
          result.stderr,
          /relay: session arguments may not set --settings or --setting-sources/
        )
        assert.equal(existsSync(join(home, 'sessions')), false)
        assert.equal(existsSync(argvFile), false)
      })
    }

    for (const forbidden of forbiddenArgs) {
      it(`Given --driver-state <dir> and the caller argument ${forbidden[0]}, When relay.sh session runs, Then it exits 2, writes no settings file and claude is never run`, () => {
        // Arrange
        writeLanes(LANES)
        run(['start', ...DAEMON_FLAGS])
        const dir = stateDir('ds')

        // Act
        const result = run([
          'session',
          'a',
          '--driver-state',
          dir,
          '--',
          '-p',
          'hi',
          ...forbidden,
        ])

        // Assert
        assert.equal(result.status, 2)
        assert.match(
          result.stderr,
          /relay: session arguments may not set --settings or --setting-sources/
        )
        assert.equal(existsSync(join(home, 'sessions')), false)
        assert.equal(existsSync(argvFile), false)
      })
    }

    for (const [word, buildArgs] of [
      ['undriven', () => ['session', 'a', '--', '-p', 'hi']],
      [
        'driven',
        () => [
          'session',
          'a',
          '--driver-state',
          stateDir('ds'),
          '--',
          '-p',
          'hi',
        ],
      ],
    ]) {
      it(`Given a config.json holding sentinel tokens, When relay.sh session runs ${word}, Then neither sentinel is in the settings file or in claude's environment`, () => {
        // Arrange
        mkdirSync(home, { recursive: true })
        writeFileSync(
          join(home, 'config.json'),
          '{"appToken":"xapp-SENTINEL-APP","botToken":"xoxb-SENTINEL-BOT","allowList":["U1"]}',
          { mode: 0o600 }
        )
        chmodSync(home, 0o700)
        writeLanes(LANES)
        run(['start', ...DAEMON_FLAGS])
        const args = buildArgs()

        // Act
        const result = run(args)

        // Assert
        assert.equal(result.status, 0, result.stderr)
        const settingsText = readFileSync(claudeArgv()[4], 'utf8')
        for (const sentinel of ['xapp-SENTINEL-APP', 'xoxb-SENTINEL-BOT']) {
          assert.equal(settingsText.includes(sentinel), false)
          assert.equal(claudeEnv().includes(sentinel), false)
        }
      })
    }

    it('Given --driver-state <dir> and a lane missing from the table, When relay.sh session runs, Then it exits 2 with the relay-session refusal and claude is never run', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      const dir = stateDir('ds')

      // Act
      const result = run(['session', 'zz', '--driver-state', dir])

      // Assert
      assert.equal(result.status, 2)
      assert.equal(
        result.stderr,
        'relay-session: refused: lane zz is not in the lane table\n'
      )
      assert.equal(existsSync(argvFile), false)
    })

    it('Given CRAFT_DRIVER_STATE set in the caller env and a lane missing from the table, When relay.sh session runs, Then it exits 2 with the relay-session refusal alone and claude is never run', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])
      env.CRAFT_DRIVER_STATE = stateDir('inherited')

      // Act
      const result = run(['session', 'zz'])

      // Assert
      assert.equal(result.status, 2)
      assert.equal(
        result.stderr,
        'relay-session: refused: lane zz is not in the lane table\n'
      )
      assert.equal(existsSync(argvFile), false)
    })
  })

  describe('usage', () => {
    it('Given an unknown command, When relay.sh runs, Then it prints usage and exits 2', () => {
      // Arrange
      const args = ['bogus']

      // Act
      const result = run(args)

      // Assert
      assert.equal(result.status, 2)
      assert.match(result.stderr, /usage: relay\.sh/)
    })
  })
})
