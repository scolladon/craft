'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const GUIDE = path.join(__dirname, '..', 'docs', 'guides', 'ask-relay.md');

const WANTED_MANIFEST_LINES = [
  'socket_mode_enabled: true',
  'is_enabled: true',
  'token_rotation_enabled: false',
  '- chat:write',
  '- channels:history',
  '- channels:read',
  '- channels:manage',
  '- message.channels',
];

function firstYamlFence(text) {
  const match = /```yaml\n([\s\S]*?)\n```/.exec(text);
  return match ? match[1] : '';
}

describe('ask relay guide', () => {
  it('Given the ask relay guide, When its yaml fence is read, Then Socket Mode, interactivity and every scope the adapter needs are declared', () => {
    // Arrange
    const sut = fs.readFileSync(GUIDE, 'utf8');

    // Act
    const lines = firstYamlFence(sut).split('\n').map((line) => line.trim());

    // Assert
    for (const wanted of WANTED_MANIFEST_LINES) {
      assert.ok(lines.includes(wanted), `manifest lacks "${wanted}"`);
    }
  });

  it('Given the ask relay guide, When read, Then it names CRAFT_RELAY_HOME, the canned dry run and --setting-sources user', () => {
    // Arrange
    const sut = fs.readFileSync(GUIDE, 'utf8');

    // Act
    const result = ['CRAFT_RELAY_HOME', '--adapter canned', '--setting-sources user'].filter((term) => !sut.includes(term));

    // Assert
    assert.deepEqual(result, []);
  });
});
