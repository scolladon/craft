import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadConfig } from '../../src/relay/config.js';

const FIXTURES = {
  canned: { allowList: ['u1'] },
  slack: {
    appToken: 'xapp-test',
    botToken: 'xoxb-test',
    projects: { craft: 'C1' },
    allowList: ['U1'],
  },
};

const write = (content, { fileMode = 0o600, dirMode = 0o700 } = {}) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'cfg-')), 'conf');
  mkdirSync(dir);
  chmodSync(dir, dirMode);
  const path = join(dir, 'secrets.json');
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  chmodSync(path, fileMode);
  return path;
};

const refusal = (path, adapter) => {
  try {
    loadConfig(path, adapter);
  } catch (error) {
    return error.message;
  }
  return null;
};

describe('loadConfig', () => {
  it('Given a 0600 file in a 0700 dir, When loaded, Then the slack config is frozen', () => {
    // Arrange
    const sut = loadConfig;

    // Act
    const result = sut(write(FIXTURES.slack), 'slack');

    // Assert
    assert.equal(result.botToken, 'xoxb-test');
    assert.equal(Object.isFrozen(result), true);
  });

  it('Given each valid fixture, When loaded, Then it loads', () => {
    // Arrange
    const sut = loadConfig;

    // Act
    const result = Object.entries(FIXTURES).map(([adapter, fixture]) => sut(write(fixture), adapter));

    // Assert
    assert.equal(result.filter(Boolean).length, Object.keys(FIXTURES).length);
  });

  it('Given numeric ids, When loaded, Then allowList holds strings', () => {
    // Arrange
    const sut = loadConfig;

    // Act
    const result = sut(write({ ...FIXTURES.slack, allowList: [7] }), 'slack');

    // Assert
    assert.deepEqual(result.allowList, ['7']);
  });

  it('Given a 0644 file, When loaded, Then it is refused naming the file', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write(FIXTURES.slack, { fileMode: 0o644 }), 'slack');

    // Assert
    assert.match(result, /^config refused: .*file/);
  });

  it('Given a 0600 file in a 0755 dir, When loaded, Then it is refused naming the dir', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write(FIXTURES.slack, { dirMode: 0o755 }), 'slack');

    // Assert
    assert.match(result, /^config refused: .*dir/);
  });

  it('Given invalid JSON, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write('{nope'), 'slack');

    // Assert
    assert.match(result, /^config refused: /);
  });

  it('Given an unknown adapter, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write(FIXTURES.slack), 'irc');

    // Assert
    assert.match(result, /^config refused: /);
  });

  it('Given slack without botToken, When loaded, Then it is refused naming the key', () => {
    // Arrange
    const sut = refusal;
    const { botToken, ...rest } = FIXTURES.slack;

    // Act
    const result = sut(write(rest), 'slack');

    // Assert
    assert.match(result, /botToken/);
  });

  it('Given a slack token with the wrong prefix, When loaded, Then the refusal never quotes it', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...FIXTURES.slack, botToken: 'xoxb-test'.replace('xoxb', 'bad') }), 'slack');

    // Assert
    assert.match(result, /botToken/);
    assert.equal(result.includes('bad-test'), false);
  });

  it('Given any refusal, When read, Then it never contains the secret', () => {
    // Arrange
    const sut = refusal;
    const { allowList, ...rest } = FIXTURES.slack;

    // Act
    const result = sut(write(rest), 'slack');

    // Assert
    assert.equal(result.includes('xoxb-test'), false);
  });

  it('Given canned with an empty allowList, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ allowList: [] }), 'canned');

    // Assert
    assert.match(result, /allowList/);
  });

  it('Given slack with no or empty projects, When loaded, Then it loads', () => {
    // Arrange
    const sut = refusal;
    const { projects, ...rest } = FIXTURES.slack;

    // Act
    const result = [rest, { ...rest, projects: {} }].map((config) => sut(write(config), 'slack'));

    // Assert
    assert.deepEqual(result, [null, null]);
  });

  it('Given slack with a project mapped to no channel id, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...FIXTURES.slack, projects: { craft: '' } }), 'slack');

    // Assert
    assert.match(result, /projects/);
  });

  it('Given a missing file, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut('/nonexistent/secrets.json', 'slack');

    // Assert
    assert.match(result, /^config refused: /);
  });

  it('Given a .git entry two levels above the config dir, When loaded, Then it is refused as inside a git work tree', () => {
    // Arrange
    const sut = refusal;
    const root = mkdtempSync(join(tmpdir(), 'cfg-'));
    writeFileSync(join(root, '.git'), 'gitdir: x\n');
    const dir = join(root, 'a', 'conf');
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o700);
    const path = join(dir, 'secrets.json');
    writeFileSync(path, JSON.stringify(FIXTURES.slack));
    chmodSync(path, 0o600);

    // Act
    const result = sut(path, 'slack');

    // Assert
    assert.match(result, /inside a git work tree/);
  });
});
