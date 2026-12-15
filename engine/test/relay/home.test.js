import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTROL_SOCKET, REGISTERED_LANE } from '../../src/relay/home.js';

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
