import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const RELAY_SH = fileURLToPath(
  new URL('../../../scripts/relay.sh', import.meta.url)
)
const DAEMON_FLAGS = ['--adapter', 'canned', '--canned-delay-s', '1']
const LANES = 'a craft task\nb craft t2\n'

describe('relay.sh', () => {
  let root
  let home
  let env
  let argvFile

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
  const waitUntilDead = pid => {
    const deadline = Date.now() + 10000
    while (isAlive(pid) && Date.now() < deadline) {
      spawnSync('sleep', ['0.1'])
    }
    return !isAlive(pid)
  }

  beforeEach(() => {
    root = mkdtempSync('/tmp/r-')
    home = join(root, 'h')
    argvFile = join(root, 'argv.txt')
    mkdirSync(join(root, 'bin'))
    const stub = join(root, 'bin', 'claude')
    writeFileSync(
      stub,
      '#!/bin/bash\nprintf \'%s\\n\' "$@" > "$CLAUDE_ARGV"\n'
    )
    chmodSync(stub, 0o755)
    env = {
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      HOME: root,
      CRAFT_RELAY_HOME: home,
      CLAUDE_ARGV: argvFile,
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

    it('Given no lane table, When relay.sh start runs, Then it exits 1 naming the missing table and records no pid', () => {
      // Arrange
      mkdirSync(home, { recursive: true })

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stderr, /relay: no lane table at .*\/lanes/)
      assert.equal(existsSync(pidFile()), false)
    })

    it('Given a lane table the daemon refuses, When relay.sh start runs, Then it exits 1, prints the daemon refusal and leaves no pid file', () => {
      // Arrange
      writeLanes('a p\n')

      // Act
      const result = run(['start', ...DAEMON_FLAGS])

      // Assert
      assert.equal(result.status, 1)
      assert.match(result.stderr, /relay: failed to start/)
      assert.match(result.stderr, /relay: /)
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

    it('Given a caller-supplied --setting-sources after the separator, When relay.sh session runs, Then the launcher flags stay first in the argv', () => {
      // Arrange
      writeLanes(LANES)
      run(['start', ...DAEMON_FLAGS])

      // Act
      const result = run(['session', 'a', '--', '--setting-sources', 'project'])

      // Assert
      assert.equal(result.status, 0, result.stderr)
      const argv = readFileSync(argvFile, 'utf8').trimEnd().split('\n')
      assert.deepEqual(argv.slice(0, 4), [
        '--bg',
        '--setting-sources',
        'user',
        '--settings',
      ])
      assert.deepEqual(argv.slice(5), ['--setting-sources', 'project'])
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
