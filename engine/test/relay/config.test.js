import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { loadConfig } from '../../src/relay/config.js';

const SLACK = {
  appToken: 'xapp-test',
  botToken: 'xoxb-test',
  projects: { craft: 'C1' },
  allowList: ['U1'],
};

const roots = [];

const newRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cfg-'));
  roots.push(root);
  return root;
};

const writeUnder = (dir, content, { fileMode = 0o600, dirMode = 0o700 } = {}) => {
  mkdirSync(dir, { recursive: true });
  chmodSync(dir, dirMode);
  const path = join(dir, 'secrets.json');
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  chmodSync(path, fileMode);
  return path;
};

const write = (content, modes) => writeUnder(join(newRoot(), 'conf'), content, modes);

const refusal = (path, adapter) => {
  try {
    loadConfig(path, adapter);
  } catch (error) {
    return error.message;
  }
  return null;
};

describe('loadConfig', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it('Given a 0600 file in a 0700 dir, When loaded, Then the slack config is frozen', () => {
    // Arrange
    const sut = loadConfig;

    // Act
    const result = sut(write(SLACK), 'slack');

    // Assert
    assert.equal(result.botToken, 'xoxb-test');
    assert.equal(Object.isFrozen(result), true);
  });

  it('Given numeric ids, When loaded, Then allowList holds strings', () => {
    // Arrange
    const sut = loadConfig;

    // Act
    const result = sut(write({ ...SLACK, allowList: [7] }), 'slack');

    // Assert
    assert.deepEqual(result.allowList, ['7']);
  });

  it('Given a 0644 file, When loaded, Then it is refused naming the file', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write(SLACK, { fileMode: 0o644 }), 'slack');

    // Assert
    assert.equal(result, 'config refused: group/other-accessible file');
  });

  it('Given a 0600 file in a 0755 dir, When loaded, Then it is refused naming the dir', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write(SLACK, { dirMode: 0o755 }), 'slack');

    // Assert
    assert.equal(result, 'config refused: group/other-accessible dir');
  });

  it('Given invalid JSON, When loaded, Then it is refused as unparseable', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write('{nope'), 'slack');

    // Assert
    assert.equal(result, 'config refused: unparseable file');
  });

  it('Given JSON that is not an object, When loaded, Then it is refused as not an object', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = ['null', '[]', '"text"'].map((content) => sut(write(content), 'slack'));

    // Assert
    assert.deepEqual(result, Array(3).fill('config refused: config is not an object'));
  });

  it('Given an adapter that carries no config, When loaded, Then it is refused as unknown', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = ['irc', 'canned'].map((adapter) => sut(write(SLACK), adapter));

    // Assert
    assert.deepEqual(result, ['config refused: unknown adapter', 'config refused: unknown adapter']);
  });

  it('Given slack without botToken, When loaded, Then it is refused naming the key', () => {
    // Arrange
    const sut = refusal;
    const { botToken, ...rest } = SLACK;

    // Act
    const result = sut(write(rest), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key botToken');
  });

  it('Given a slack token with the wrong prefix, When loaded, Then the refusal never quotes it', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...SLACK, botToken: 'xoxb-test'.replace('xoxb', 'bad') }), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key botToken');
    assert.equal(result.includes('bad-test'), false);
  });

  it('Given a slack app token with the wrong prefix, When loaded, Then it is refused naming the key', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...SLACK, appToken: 'bad-test' }), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key appToken');
  });

  it('Given slack without an allowList, When loaded, Then the refusal names the key and never contains the secret', () => {
    // Arrange
    const sut = refusal;
    const { allowList, ...rest } = SLACK;

    // Act
    const result = sut(write(rest), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key allowList');
    assert.equal(result.includes('xoxb-test'), false);
  });

  it('Given slack with an empty allowList, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...SLACK, allowList: [] }), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key allowList');
  });

  it('Given slack with no or empty projects, When loaded, Then it loads', () => {
    // Arrange
    const sut = refusal;
    const { projects, ...rest } = SLACK;

    // Act
    const result = [rest, { ...rest, projects: {} }].map((config) => sut(write(config), 'slack'));

    // Assert
    assert.deepEqual(result, [null, null]);
  });

  it('Given slack with a project mapped to no channel id, When loaded, Then it is refused', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(write({ ...SLACK, projects: { craft: '' } }), 'slack');

    // Assert
    assert.equal(result, 'config refused: missing or invalid key projects');
  });

  it('Given a missing file, When loaded, Then it is refused as unreadable', () => {
    // Arrange
    const sut = refusal;

    // Act
    const result = sut(join(newRoot(), 'conf', 'secrets.json'), 'slack');

    // Assert
    assert.equal(result, 'config refused: unreadable file');
  });

  it('Given a .git entry two levels above the config dir, When loaded, Then it is refused as inside a git work tree', () => {
    // Arrange
    const sut = refusal;
    const root = newRoot();
    writeFileSync(join(root, '.git'), 'gitdir: x\n');
    const path = writeUnder(join(root, 'a', 'conf'), SLACK);

    // Act
    const result = sut(path, 'slack');

    // Assert
    assert.equal(result, 'config refused: inside a git work tree');
  });
});
