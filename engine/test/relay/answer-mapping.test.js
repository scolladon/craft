import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  askBody,
  dedupeKey,
  isRelayable,
  toAskHookOutput,
} from '../../src/relay/answer-mapping.js';

const askPayload = (overrides = {}) => ({
  session_id: 'sid-1',
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  tool_use_id: 'toolu_1',
  tool_input: {
    questions: [
      {
        question: 'Pick one?',
        header: 'H',
        options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }],
        multiSelect: false,
      },
    ],
  },
  ...overrides,
});

describe('answer mapping', () => {
  it('Given a PreToolUse Bash call, When checked, Then it is not relayed', () => {
    // Arrange
    const sut = isRelayable;

    // Act
    const result = sut(askPayload({ tool_name: 'Bash' }));

    // Assert
    assert.equal(result, false);
  });

  it('Given a PermissionRequest for a Bash call, When checked, Then it is not relayed', () => {
    // Arrange
    const sut = isRelayable;

    // Act
    const result = sut({ ...askPayload(), tool_name: 'Bash', hook_event_name: 'PermissionRequest' });

    // Assert
    assert.equal(result, false);
  });

  it('Given a PreToolUse AskUserQuestion call, When checked, Then it is relayed', () => {
    // Arrange
    const sut = isRelayable;

    // Act
    const result = sut(askPayload());

    // Assert
    assert.equal(result, true);
  });

  it('Given an ask, When keyed, Then the key is the session id, a colon and 16 hex characters', () => {
    // Arrange
    const sut = dedupeKey;

    // Act
    const result = sut(askPayload());

    // Assert
    assert.match(result, /^sid-1:[0-9a-f]{16}$/);
  });

  it('Given two asks differing in content, When keyed, Then their keys differ', () => {
    // Arrange
    const sut = dedupeKey;
    const other = askPayload({ tool_input: { questions: [{ question: 'Other?', options: [{ label: 'A' }], multiSelect: false }] } });

    // Act
    const result = sut(other);

    // Assert
    assert.notEqual(result, sut(askPayload()));
  });

  it('Given a multiSelect flag that is not true, When its body is built, Then it is false', () => {
    // Arrange
    const sut = askBody;
    const payload = askPayload({ tool_input: { questions: [{ question: 'Q?', options: [{ label: 'A' }] }] } });

    // Act
    const result = sut(payload);

    // Assert
    assert.equal(result.questions[0].multiSelect, false);
  });

  it('Given a non-string single answer, When mapped, Then it is stringified', () => {
    // Arrange
    const sut = toAskHookOutput;

    // Act
    const result = sut(askPayload(), { 'Pick one?': 3 });

    // Assert
    assert.equal(result.hookSpecificOutput.updatedInput.answers['Pick one?'], '3');
  });

  it('Given a PermissionRequest for AskUserQuestion after the ask hook expired, When checked, Then it is not relayed', () => {
    // Arrange
    const sut = isRelayable;

    // Act
    const result = sut(askPayload({ hook_event_name: 'PermissionRequest' }));

    // Assert
    assert.equal(result, false);
  });

  it('Given the same ask under a new tool_use_id, When keyed, Then the key is unchanged', () => {
    // Arrange
    const sut = dedupeKey;

    // Act
    const first = sut(askPayload());
    const restarted = sut(askPayload({ tool_use_id: 'toolu_2' }));

    // Assert
    assert.equal(restarted, first);
  });

  it('Given an ask, When its body is built, Then only labels travel, never descriptions', () => {
    // Arrange
    const sut = askBody;

    // Act
    const result = sut(askPayload());

    // Assert
    assert.deepEqual(result, { questions: [{ question: 'Pick one?', options: ['A', 'B'], multiSelect: false }] });
  });

  it('Given a multi-select answer, When mapped, Then the labels are comma-joined', () => {
    // Arrange
    const sut = toAskHookOutput;

    // Act
    const result = sut(askPayload(), { 'Pick one?': ['A', 'B'] });

    // Assert
    assert.equal(result.hookSpecificOutput.updatedInput.answers['Pick one?'], 'A, B');
  });

  it('Given a free-text answer, When mapped, Then it passes through as the answer string', () => {
    // Arrange
    const sut = toAskHookOutput;

    // Act
    const result = sut(askPayload(), { 'Pick one?': 'something else' });

    // Assert
    assert.equal(result.hookSpecificOutput.updatedInput.answers['Pick one?'], 'something else');
  });

  it('Given an answer, When mapped, Then the hook output names the PreToolUse event', () => {
    // Arrange
    const sut = toAskHookOutput;

    // Act
    const result = sut(askPayload(), { 'Pick one?': 'A' });

    // Assert
    assert.equal(result.hookSpecificOutput.hookEventName, 'PreToolUse');
  });
});
