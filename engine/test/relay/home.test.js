import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { describe, it } from 'node:test';
import { CONTROL_SOCKET, REGISTERED_LANE, laneSocketPath, relayHomeOf, sockDirOf } from '../../src/relay/home.js';

describe('REGISTERED_LANE', () => {
  it('Given p_ and 16 hex digits, When matched against the registered lane pattern, Then it matches', () => {
    // Arrange
    const sut = REGISTERED_LANE;

    // Act
    const result = sut.test('p_0123456789abcdef');

    // Assert
    assert.equal(result, true);
  });

  for (const refused of [
    'p_0123456789abcde',
    'p_0123456789abcdef0',
    'xp_0123456789abcdef',
    'p_0123456789ABCDEF',
    '../x',
    'p_0123456789abcdef/x',
    'a',
  ]) {
    it(`Given ${refused}, When matched against the registered lane pattern, Then it is refused`, () => {
      // Arrange
      const sut = REGISTERED_LANE;

      // Act
      const result = sut.test(refused);

      // Assert
      assert.equal(result, false);
    });
  }
});

describe('CONTROL_SOCKET', () => {
  it('Given the relay home names, When read, Then the control socket is _register.sock', () => {
    // Arrange
    const sut = CONTROL_SOCKET;

    // Act
    const result = sut;

    // Assert
    assert.equal(result, '_register.sock');
  });
});

describe('socket paths', () => {
  it('Given a relay home and a lane id, When its socket path is built, Then it is <home>/sock/<id>.sock', () => {
    // Arrange
    const sut = laneSocketPath;

    // Act
    const result = sut(sockDirOf('/relay'), 'p_0123456789abcdef');

    // Assert
    assert.equal(result, '/relay/sock/p_0123456789abcdef.sock');
  });
});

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
