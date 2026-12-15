import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { oneLine } from '../../src/relay/one-line.js';

describe('oneLine', () => {
  it('Given text holding a newline, a U+2028 and a NUL, When made one line, Then each becomes a space', () => {
    // Arrange
    const sut = oneLine;

    // Act
    const result = sut('a\nb\u{2028}c\x00d');

    // Assert
    assert.equal(result, 'a b c d');
  });

  it('Given text holding a C1 control, a NEL and a direction override, When made one line, Then each becomes a space', () => {
    // Arrange
    const sut = oneLine;

    // Act
    const result = sut('a\u009bb\u0085c\u202ed');

    // Assert
    assert.equal(result, 'a b c d');
  });
});
