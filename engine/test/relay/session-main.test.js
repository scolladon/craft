import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_HOOK_PATH, HOOK_TIMEOUT_S, buildSettings, hookPathProblem, main, relayHomeOf } from '../../src/relay/session-main.js';

const BIN = fileURLToPath(new URL('../../bin/relay-session.js', import.meta.url));
const HOOK = '/opt/craft/relay-hook.js';
const capture = () => ({ text: '', write(chunk) { this.text += chunk; return true; } });

describe('relay-session', () => {
  let home;
  let server;
  let io;

  const settingsFile = (id = 'a') => join(home, 'sessions', `${id}.settings.json`);
  const drivenFile = (dir, id = 'a') =>
    join(home, 'sessions', `${id}.${createHash('sha256').update(dir).digest('hex').slice(0, 16)}.settings.json`);
  const HOOKS = { PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: `"${HOOK}"`, timeout: 86400 }] }] };
  const listen = (path) => new Promise((resolveListen) => {
    server = createServer();
    server.listen(path, resolveListen);
  });

  beforeEach(async () => {
    home = mkdtempSync('/tmp/r-');
    mkdirSync(join(home, 'sock'), { mode: 0o700 });
    writeFileSync(join(home, 'lanes'), 'a craft task\n', { mode: 0o600 });
    await listen(join(home, 'sock', 'a.sock'));
    io = { env: { CRAFT_RELAY_HOME: home }, stdout: capture(), stderr: capture() };
  });

  afterEach(async () => {
    await new Promise((resolveClose) => (server ? server.close(resolveClose) : resolveClose()));
    server = undefined;
    rmSync(home, { recursive: true, force: true });
  });

  const refusal = (reason) => `relay-session: refused: ${reason}\n`;
  const assertRefused = (result, reason) => {
    assert.equal(result, 2);
    assert.equal(io.stderr.text, refusal(reason));
    assert.equal(io.stdout.text, '');
    assert.equal(existsSync(join(home, 'sessions')) && existsSync(settingsFile()), false);
  };

  describe('relayHomeOf', () => {
    it('Given CRAFT_RELAY_HOME unset, When the relay home is resolved, Then it is .config/craft-relay under the home dir', () => {
      // Arrange
      const sut = relayHomeOf;

      // Act
      const result = sut({}, '/h');

      // Assert
      assert.equal(result, '/h/.config/craft-relay');
    });

    it('Given CRAFT_RELAY_HOME empty, When resolved, Then it falls back to the default', () => {
      // Arrange
      const sut = relayHomeOf;

      // Act
      const result = sut({ CRAFT_RELAY_HOME: '' }, '/h');

      // Assert
      assert.equal(result, '/h/.config/craft-relay');
    });

    it('Given CRAFT_RELAY_HOME set to a relative path, When resolved, Then it is made absolute', () => {
      // Arrange
      const sut = relayHomeOf;

      // Act
      const result = sut({ CRAFT_RELAY_HOME: 'rel/dir' }, '/h');

      // Assert
      assert.equal(isAbsolute(result), true);
      assert.ok(result.endsWith('/rel/dir'));
    });
  });

  describe('DEFAULT_HOOK_PATH', () => {
    it('Given the default hook path, When read, Then it is absolute and names engine/bin/relay-hook.js', () => {
      // Arrange
      const sut = DEFAULT_HOOK_PATH;

      // Act
      const result = sut;

      // Assert
      assert.equal(isAbsolute(result), true);
      assert.ok(result.endsWith('/engine/bin/relay-hook.js'));
    });
  });

  describe('buildSettings', () => {
    it('Given a socket and hook path, When built, Then only env and one AskUserQuestion hook exist', () => {
      // Arrange
      const sut = buildSettings;

      // Act
      const result = sut({ socketPath: '/s/a.sock', hookPath: HOOK });

      // Assert
      assert.deepEqual(result, {
        env: { RELAY_SOCKET: '/s/a.sock' },
        hooks: { PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: `"${HOOK}"`, timeout: 86400 }] }] },
      });
      assert.equal(HOOK_TIMEOUT_S, 86400);
    });
  });

  describe('buildSettings driver state', () => {
    it('Given a socket, a hook path and a driver state, When built, Then env holds RELAY_SOCKET then CRAFT_DRIVER_STATE and the hooks are unchanged', () => {
      // Arrange
      const sut = buildSettings;

      // Act
      const result = sut({ socketPath: '/s/a.sock', hookPath: HOOK, driverState: '/srv/state/entry-1' });

      // Assert
      assert.deepEqual(result, {
        env: { RELAY_SOCKET: '/s/a.sock', CRAFT_DRIVER_STATE: '/srv/state/entry-1' },
        hooks: HOOKS,
      });
      assert.deepEqual(Object.keys(result.env), ['RELAY_SOCKET', 'CRAFT_DRIVER_STATE']);
    });

    it('Given no driver state, When built, Then env has the RELAY_SOCKET key alone', () => {
      // Arrange
      const sut = buildSettings;

      // Act
      const results = [
        sut({ socketPath: '/s/a.sock', hookPath: HOOK }),
        sut({ socketPath: '/s/a.sock', hookPath: HOOK, driverState: undefined }),
      ];

      // Assert
      for (const result of results) {
        assert.deepEqual(Object.keys(result.env), ['RELAY_SOCKET']);
        assert.equal(Object.hasOwn(result.env, 'CRAFT_DRIVER_STATE'), false);
      }
    });
  });

  describe('hookPathProblem', () => {
    const rows = [
      ['a double quote', 'a"b'],
      ['a dollar sign', 'a$b'],
      ['a backtick', 'a`b'],
      ['a backslash', 'a\\b'],
      ['a newline', 'a\nb'],
      ['a DEL character', 'a\u007fb'],
    ];
    for (const [word, path] of rows) {
      it(`Given a hook path holding ${word}, When checked, Then it names the quoting problem`, () => {
        // Arrange
        const sut = hookPathProblem;

        // Act
        const result = sut(path);

        // Assert
        assert.equal(result, 'hook path holds a character the settings cannot quote');
      });
    }

    it('Given a plain hook path, When checked, Then there is no problem', () => {
      // Arrange
      const sut = hookPathProblem;

      // Act
      const result = sut(HOOK);

      // Assert
      assert.equal(result, null);
    });
  });

  describe('main with a driver state', () => {
    const STATE_1 = '/srv/state/entry-1';
    const FILE_1 = 'a.b9b36e1ed9d11497.settings.json';
    const FILE_2 = 'a.2df299644e38911d.settings.json';

    it('Given lane a and a driver state, When the settings are written, Then the file is named by the first 16 hex digits of the sha256 of the dir, mode 0600, and holds exactly the socket env, the driver state and one AskUserQuestion hook', async () => {
      // Arrange
      const sut = main;

      // Act
      const result = await sut(['a', '--driver-state', STATE_1], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(io.stdout.text, `${join(home, 'sessions', FILE_1)}\n`);
      assert.deepEqual(readdirSync(join(home, 'sessions')), [FILE_1]);
      assert.equal(statSync(join(home, 'sessions', FILE_1)).mode & 0o777, 0o600);
      const parsed = JSON.parse(readFileSync(join(home, 'sessions', FILE_1), 'utf8'));
      assert.deepEqual(parsed, {
        env: { RELAY_SOCKET: join(home, 'sock', 'a.sock'), CRAFT_DRIVER_STATE: STATE_1 },
        hooks: HOOKS,
      });
      assert.deepEqual(Object.keys(parsed.env), ['RELAY_SOCKET', 'CRAFT_DRIVER_STATE']);
    });

    it('Given a driver state holding a double quote, a dollar sign, a backtick, a backslash and a newline, When the settings are written, Then it is accepted and parses back byte-equal', async () => {
      // Arrange
      const sut = main;
      const value = ['/srv/', '"', '$', String.fromCharCode(96), '\\', '\n', 'x'].join('');

      // Act
      const result = await sut(['a', '--driver-state', value], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(io.stderr.text, '');
      assert.equal(JSON.parse(readFileSync(drivenFile(value), 'utf8')).env.CRAFT_DRIVER_STATE, value);
    });

    it('Given the same driver state written twice, When the settings are written, Then sessions holds one driven file', async () => {
      // Arrange
      const sut = main;

      // Act
      const first = await sut(['a', '--driver-state', STATE_1], io, { hookPath: HOOK });
      const second = await sut(['a', '--driver-state', STATE_1], io, { hookPath: HOOK });

      // Assert
      assert.equal(first, 0);
      assert.equal(second, 0);
      assert.deepEqual(readdirSync(join(home, 'sessions')), [FILE_1]);
    });

    it('Given two driver states, When written in turn, Then two files exist and the first keeps its inode and content', async () => {
      // Arrange
      const sut = main;
      await sut(['a', '--driver-state', STATE_1], io, { hookPath: HOOK });
      const file1 = join(home, 'sessions', FILE_1);
      const inode = statSync(file1).ino;
      const text = readFileSync(file1, 'utf8');

      // Act
      const result = await sut(['a', '--driver-state', '/srv/state/entry-2'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.deepEqual(readdirSync(join(home, 'sessions')).sort(), [FILE_2, FILE_1]);
      assert.equal(statSync(file1).ino, inode);
      assert.equal(readFileSync(file1, 'utf8'), text);
      assert.equal(JSON.parse(readFileSync(join(home, 'sessions', FILE_2), 'utf8')).env.CRAFT_DRIVER_STATE, '/srv/state/entry-2');
    });

    it('Given an undriven settings file for lane a, When a driven launch writes, Then the undriven file keeps its inode and content', async () => {
      // Arrange
      const sut = main;
      await sut(['a'], io, { hookPath: HOOK });
      const inode = statSync(settingsFile()).ino;
      const text = readFileSync(settingsFile(), 'utf8');

      // Act
      const result = await sut(['a', '--driver-state', STATE_1], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(statSync(settingsFile()).ino, inode);
      assert.equal(readFileSync(settingsFile(), 'utf8'), text);
      assert.ok(existsSync(join(home, 'sessions', FILE_1)));
    });
  });

  describe('main', () => {
    it('Given lane a with a live socket, When the session settings are written, Then the file is mode 0600 under sessions and holds exactly the socket env and one AskUserQuestion hook', async () => {
      // Arrange
      const sut = main;

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(io.stdout.text, `${settingsFile()}\n`);
      assert.equal(statSync(settingsFile()).mode & 0o777, 0o600);
      assert.equal(statSync(join(home, 'sessions')).mode & 0o777, 0o700);
      assert.deepEqual(JSON.parse(readFileSync(settingsFile(), 'utf8')), {
        env: { RELAY_SOCKET: join(home, 'sock', 'a.sock') },
        hooks: { PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: `"${HOOK}"`, timeout: 86400 }] }] },
      });
      assert.deepEqual(readdirSync(join(home, 'sessions')), ['a.settings.json']);
    });

    it('Given a pre-existing wider settings file, When rewritten, Then it ends mode 0600', async () => {
      // Arrange
      const sut = main;
      mkdirSync(join(home, 'sessions'), { mode: 0o700 });
      writeFileSync(settingsFile(), '{}', { mode: 0o644 });
      chmodSync(settingsFile(), 0o644);

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(statSync(settingsFile()).mode & 0o777, 0o600);
    });

    it('Given a symlink planted at the settings path, When the settings are written, Then its target is untouched and the settings file is a regular file', async () => {
      // Arrange
      const sut = main;
      const victim = join(home, 'victim');
      mkdirSync(join(home, 'sessions'), { mode: 0o700 });
      writeFileSync(victim, 'untouched');
      symlinkSync(victim, settingsFile());

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(readFileSync(victim, 'utf8'), 'untouched');
      assert.equal(lstatSync(settingsFile()).isFile(), true);
      assert.equal(JSON.parse(readFileSync(settingsFile(), 'utf8')).env.RELAY_SOCKET, join(home, 'sock', 'a.sock'));
    });

    it('Given a pre-existing wider sessions dir, When the settings are written, Then the dir ends mode 0700', async () => {
      // Arrange
      const sut = main;
      mkdirSync(join(home, 'sessions'));
      chmodSync(join(home, 'sessions'), 0o755);

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 0);
      assert.equal(statSync(join(home, 'sessions')).mode & 0o777, 0o700);
    });

    it('Given a settings path that cannot be replaced, When the settings are written, Then the error is rethrown and no staging directory is left', async () => {
      // Arrange
      const sut = main;
      mkdirSync(join(settingsFile(), 'occupied'), { recursive: true });

      // Act
      const result = sut(['a'], io, { hookPath: HOOK });

      // Assert
      await assert.rejects(result);
      assert.deepEqual(readdirSync(join(home, 'sessions')), ['a.settings.json']);
      assert.equal(io.stderr.text, '');
    });

    it('Given a failure that is not a refusal, When the settings are written, Then the error is rethrown and nothing is reported as a refusal', async () => {
      // Arrange
      const sut = main;
      const connect = () => {
        throw new Error('boom');
      };

      // Act
      const result = sut(['a'], io, { hookPath: HOOK, connect });

      // Assert
      await assert.rejects(result, /^Error: boom$/);
      assert.equal(io.stderr.text, '');
      assert.equal(io.stdout.text, '');
    });

    it('Given the default home dep, When no relay home is set, Then the lane table is read under the default home', async () => {
      // Arrange
      const sut = main;
      io.env = {};

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, home: join(home, 'nohome') });

      // Assert
      assert.equal(result, 2);
      assert.equal(io.stderr.text.startsWith('relay-session: refused: lane table unreadable: '), true);
      assert.equal(io.stderr.text.includes(join(home, 'nohome', '.config', 'craft-relay', 'lanes')), true);
    });

    const hookRows = [
      ['a double quote', 'a"b'],
      ['a dollar sign', 'a$b'],
      ['a backtick', 'a`b'],
      ['a backslash', 'a\\b'],
      ['a newline', 'a\nb'],
      ['a DEL character', 'a\u007fb'],
    ];
    for (const [word, hookPath] of hookRows) {
      it(`Given a hook path holding ${word}, When the settings are written, Then it is refused and no settings file exists`, async () => {
        // Arrange
        const sut = main;

        // Act
        const result = await sut(['a'], io, { hookPath });

        // Assert
        assertRefused(result, 'hook path holds a character the settings cannot quote');
      });
    }

    it('Given a lane id missing from the lane table, When the settings are written, Then it is refused with exit 2 and no file', async () => {
      // Arrange
      const sut = main;

      // Act
      const result = await sut(['b'], io, { hookPath: HOOK });

      // Assert
      assertRefused(result, 'lane b is not in the lane table');
    });

    it('Given a lane id climbing out of the home, When the settings are written, Then it is refused as not in the table and creates no file', async () => {
      // Arrange
      const sut = main;

      // Act
      const result = await sut(['../x'], io, { hookPath: HOOK });

      // Assert
      assertRefused(result, 'lane ../x is not in the lane table');
      assert.equal(existsSync(join(home, '..', 'x.settings.json')), false);
      assert.equal(existsSync(join(home, 'sessions')), false);
    });

    it('Given an unreadable lane table, When the settings are written, Then it is refused', async () => {
      // Arrange
      const sut = main;
      rmSync(join(home, 'lanes'));

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 2);
      assert.match(io.stderr.text, /^relay-session: refused: lane table unreadable: .+\n$/);
      assert.equal(existsSync(join(home, 'sessions')), false);
    });

    it('Given a malformed lane table, When the settings are written, Then the table refusal is relayed', async () => {
      // Arrange
      const sut = main;
      writeFileSync(join(home, 'lanes'), 'BAD LINE\n');

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK });

      // Assert
      assert.equal(result, 2);
      assert.match(io.stderr.text, /^relay-session: refused: lane table refused: .+\n$/);
      assert.equal(existsSync(join(home, 'sessions')), false);
    });

    const usageRows = [
      ['no argument', []],
      ['two arguments', ['a', 'b']],
      ['a bare --driver-state', ['a', '--driver-state']],
      ['an empty driver state', ['a', '--driver-state', '']],
      ['another flag before a dir', ['a', '--other', '/x']],
      ['a word after the driver state', ['a', '--driver-state', '/x', 'extra']],
    ];
    for (const [word, argv] of usageRows) {
      it(`Given ${word}, When the settings are written, Then the usage is refused`, async () => {
        // Arrange
        const sut = main;

        // Act
        const result = await sut(argv, io, { hookPath: HOOK });

        // Assert
        assert.equal(result, 2);
        assert.equal(io.stderr.text, 'relay-session: refused: usage: relay-session <lane> [--driver-state <dir>]\n');
        assert.equal(existsSync(join(home, 'sessions')), false);
      });
    }

    it('Given lane a whose socket file has no listener, When the settings are written, Then it is refused as having no live socket', async () => {
      // Arrange
      const sut = main;
      const other = mkdtempSync('/tmp/r-');
      mkdirSync(join(other, 'sock'), { mode: 0o700 });
      writeFileSync(join(other, 'lanes'), 'a craft task\n');
      writeFileSync(join(other, 'sock', 'a.sock'), '');
      io.env = { CRAFT_RELAY_HOME: other };

      try {
        // Act
        const result = await sut(['a'], io, { hookPath: HOOK, probeTimeoutMs: 200 });

        // Assert
        assert.equal(result, 2);
        assert.equal(io.stderr.text, refusal('lane a has no live socket: start the relay first'));
        assert.equal(existsSync(join(other, 'sessions')), false);
      } finally {
        rmSync(other, { recursive: true, force: true });
      }
    });

    it('Given lane a whose socket path does not exist, When the settings are written, Then it is refused as having no live socket', async () => {
      // Arrange
      const sut = main;
      rmSync(join(home, 'sock', 'a.sock'), { force: true });

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, probeTimeoutMs: 200 });

      // Assert
      assertRefused(result, 'lane a has no live socket: start the relay first');
    });

    it('Given a connection that never completes, When the settings are written, Then the probe times out, is destroyed and the lane is refused', async () => {
      // Arrange
      const sut = main;
      const events = [];
      const connect = () => ({
        once() { return this; },
        destroy() { events.push('destroy'); },
      });

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, connect, probeTimeoutMs: 20 });

      // Assert
      assertRefused(result, 'lane a has no live socket: start the relay first');
      assert.deepEqual(events, ['destroy']);
    });

    it('Given the relay-session bin and a live lane, When spawned, Then it prints the settings path and exits 0', () => {
      // Arrange
      const env = { PATH: process.env.PATH, CRAFT_RELAY_HOME: home };
      const sut = () => spawnSync(process.execPath, [BIN, 'a'], { encoding: 'utf8', env });

      // Act
      const result = sut();

      // Assert
      assert.equal(result.status, 0);
      assert.equal(result.stdout, `${settingsFile()}\n`);
    });

    it('Given a live lane, When the settings are written, Then the probe socket is destroyed once', async () => {
      // Arrange
      const sut = main;
      const events = [];
      const connect = (path) => {
        const handlers = {};
        const probe = {
          once(name, handler) { handlers[name] = handler; return probe; },
          destroy() { events.push('destroy'); },
        };
        events.push(path);
        setImmediate(() => handlers.connect());
        return probe;
      };

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, connect, probeTimeoutMs: 500 });

      // Assert
      assert.equal(result, 0);
      assert.deepEqual(events, [join(home, 'sock', 'a.sock'), 'destroy']);
    });

    const scriptedProbe = (script) => {
      const state = { destroys: 0, destroysAfterScript: undefined };
      const connect = () => {
        const handlers = {};
        const probe = {
          once(name, handler) { handlers[name] = handler; return probe; },
          destroy() { state.destroys += 1; },
        };
        setImmediate(() => {
          script(handlers);
          state.destroysAfterScript = state.destroys;
        });
        return probe;
      };
      return { state, connect };
    };

    it('Given a probe that connects and then errors, When the settings are written, Then the probe is destroyed once', async () => {
      // Arrange
      const sut = main;
      const { state, connect } = scriptedProbe((handlers) => {
        handlers.connect();
        handlers.error();
      });

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, connect, probeTimeoutMs: 500 });

      // Assert
      assert.equal(result, 0);
      assert.equal(state.destroys, 1);
    });

    it('Given a probe that errors, When the settings are written, Then the lane is refused and the probe is destroyed at the error, not at the timeout', async () => {
      // Arrange
      const sut = main;
      const { state, connect } = scriptedProbe((handlers) => handlers.error());

      // Act
      const result = await sut(['a'], io, { hookPath: HOOK, connect, probeTimeoutMs: 300 });

      // Assert
      assertRefused(result, 'lane a has no live socket: start the relay first');
      assert.equal(state.destroysAfterScript, 1);
      assert.equal(state.destroys, 1);
    });

    it('Given a probe that connects, When the settings are written, Then the liveness timer armed with the probe timeout is cleared', async () => {
      // Arrange
      const sut = main;
      const probeTimeoutMs = 4321;
      const { connect } = scriptedProbe((handlers) => handlers.connect());
      const armed = [];
      const cleared = [];
      const realSet = globalThis.setTimeout;
      const realClear = globalThis.clearTimeout;
      globalThis.setTimeout = (callback, ms, ...rest) => {
        const handle = realSet(callback, ms, ...rest);
        if (ms === probeTimeoutMs) armed.push(handle);
        return handle;
      };
      globalThis.clearTimeout = (handle) => {
        cleared.push(handle);
        return realClear(handle);
      };

      try {
        // Act
        const result = await sut(['a'], io, { hookPath: HOOK, connect, probeTimeoutMs });

        // Assert
        assert.equal(result, 0);
        assert.equal(armed.length, 1);
        assert.ok(cleared.includes(armed[0]));
      } finally {
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
      }
    });

    it('Given a relay home that is read-only but holds a sessions dir, When the settings are written, Then the staging directory is made inside sessions', { skip: process.getuid() === 0 }, async () => {
      // Arrange
      const sut = main;
      mkdirSync(join(home, 'sessions'), { mode: 0o700 });
      chmodSync(home, 0o500);

      try {
        // Act
        const result = await sut(['a'], io, { hookPath: HOOK });

        // Assert
        assert.equal(result, 0);
        assert.ok(existsSync(settingsFile()));
      } finally {
        chmodSync(home, 0o700);
      }
    });
  });
});
