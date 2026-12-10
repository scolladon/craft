import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { askBody } from '../../../src/relay/answer-mapping.js';
import { EXPIRED_NOTICE, REPLY_GRAMMAR } from '../../../src/relay/core.js';
import {
  escapeMrkdwn,
  parseSlackEnvelope,
  renderSlackAsk,
  renderSlackRoot,
  renderSlackSettled,
} from '../../../src/relay/adapters/slack-wire.js';

const LANE = { id: 'a', project: 'craft', task: 'task one' };
const BOT = 'U-BOT';

const questionPayload = (questions) => ({
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  session_id: 'sid-SECRET',
  tool_input: { questions },
});
const question = (text, labels, multiSelect = false) => ({
  question: text,
  multiSelect,
  options: labels.map((label) => ({ label, description: 'SECRET-DESC' })),
});
const askOf = (payload) => ({ kind: 'question', body: askBody(payload) });

describe('slack render', () => {
  it('Given an ask built from a payload, When rendered, Then the post holds question, labels, project and task and never the description, session id or file content', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Pick one?', ['Alpha', 'Beta'])]));

    // Act
    const result = JSON.stringify(sut(LANE, ask));

    // Assert
    for (const wanted of ['Pick one?', 'Alpha', 'Beta', 'craft', 'task one']) assert.ok(result.includes(wanted), wanted);
    for (const secret of ['SECRET-DESC', 'sid-SECRET', 'SECRET-BODY']) assert.equal(result.includes(secret), false, secret);
  });

  it('Given a question containing <!channel>, When rendered, Then it is escaped', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Hey <!channel> & co', ['A'])]));

    // Act
    const result = JSON.stringify(sut(LANE, ask));

    // Assert
    assert.ok(result.includes('&lt;!channel&gt; &amp; co'));
    assert.equal(result.includes('<!channel>'), false);
    assert.equal(escapeMrkdwn('<a&b>'), '&lt;a&amp;b&gt;');
  });

  const mrkdwnObjects = (node) => {
    if (Array.isArray(node)) return node.flatMap(mrkdwnObjects);
    if (node === null || typeof node !== 'object') return [];
    const nested = Object.values(node).flatMap(mrkdwnObjects);
    return node.type === 'mrkdwn' ? [node, ...nested] : nested;
  };
  const SESSION_TEXT = '@here @channel see #general http://example.test';

  it('Given question and option text holding bare mentions, a channel name and a link, When an ask is rendered, Then every mrkdwn object is verbatim so Slack parses none of them', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question(SESSION_TEXT, [SESSION_TEXT, 'B'], true)]));

    // Act
    const result = mrkdwnObjects(sut(LANE, ask));

    // Assert
    assert.equal(result.filter((object) => object.text.includes('@here')).length, 2);
    assert.deepEqual(result.map((object) => object.verbatim), result.map(() => true));
  });

  it('Given question and answer text holding bare mentions, When settled is rendered, Then every mrkdwn object is verbatim', () => {
    // Arrange
    const sut = renderSlackSettled;
    const ask = askOf(questionPayload([question(SESSION_TEXT, ['A'])]));

    // Act
    const result = mrkdwnObjects(sut(LANE, ask, { answered: [{ value: SESSION_TEXT, authorName: '<@U-1>' }] }));

    // Assert
    assert.equal(result.length, 2);
    assert.deepEqual(result.map((object) => object.verbatim), [true, true]);
  });

  it('Given a single-select question, When rendered, Then each option is a button with a truncated text and the full label as value', () => {
    // Arrange
    const sut = renderSlackAsk;
    const long = 'x'.repeat(100);
    const ask = askOf(questionPayload([question('Q?', ['A', long])]));

    // Act
    const result = sut(LANE, ask);

    // Assert
    const actions = result.blocks.find((block) => block.type === 'actions');
    assert.equal(actions.block_id, 'q0');
    assert.deepEqual(actions.elements.map((element) => element.action_id), ['q0.opt0', 'q0.opt1']);
    assert.equal(actions.elements[1].value, long);
    assert.equal(actions.elements[1].text.text.length, 75);
    assert.equal(result.text, 'craft · task one: Q?');
  });

  it('Given a multi-select question, When rendered, Then it holds checkboxes and a Submit button', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Q?', ['A', 'B'], true)]));

    // Act
    const result = sut(LANE, ask);

    // Assert
    const actions = result.blocks.find((block) => block.type === 'actions');
    assert.deepEqual(actions.elements.map((element) => element.action_id), ['q0.checks', 'q0.submit']);
    assert.deepEqual(actions.elements[0].options.map((option) => option.value), ['A', 'B']);
  });

  it('Given one or several questions, When rendered, Then the footer carries the grammar only for several', () => {
    // Arrange
    const sut = renderSlackAsk;
    const one = askOf(questionPayload([question('Q?', ['A'])]));
    const many = askOf(questionPayload([question('Q1?', ['A']), question('Q2?', ['B'])]));

    // Act
    const single = JSON.stringify(sut(LANE, one));
    const multiple = JSON.stringify(sut(LANE, many));

    // Assert
    assert.ok(single.includes('reply in thread for free text'));
    assert.equal(single.includes(escapeMrkdwn(REPLY_GRAMMAR)), false);
    assert.ok(multiple.includes(escapeMrkdwn(REPLY_GRAMMAR)));
  });

  it('Given a lane, When the root is rendered, Then it reads project and task', () => {
    // Arrange
    const sut = renderSlackRoot;

    // Act
    const result = sut(LANE);

    // Assert
    assert.deepEqual(result, { text: 'craft · task one' });
  });

  it('Given winners or an expiry, When settled is rendered, Then the controls are replaced by answer lines or the notice', () => {
    // Arrange
    const sut = renderSlackSettled;
    const ask = askOf(questionPayload([question('Q?', ['A', 'B'], true)]));
    const winner = { value: ['A', 'B'], authorName: '<@U-OWNER>' };

    // Act
    const answered = sut(LANE, ask, { answered: [winner] });
    const expired = sut(LANE, ask, { expired: true });

    // Assert
    assert.ok(JSON.stringify(answered).includes('answered by <@U-OWNER>: A, B'));
    assert.equal(answered.blocks.some((block) => block.type === 'actions'), false);
    assert.ok(JSON.stringify(expired).includes(EXPIRED_NOTICE));
  });
});

const interactive = (action, extra = {}) => ({
  envelope_id: 'env-1',
  type: 'interactive',
  payload: {
    type: 'block_actions',
    user: { id: 'U-OWNER' },
    container: { message_ts: '1700000000.000100' },
    actions: [{ action_ts: '1700000001.000200', ...action }],
    ...extra,
  },
});
const message = (event) => ({
  envelope_id: 'env-2',
  type: 'events_api',
  payload: { event: { type: 'message', user: 'U-OWNER', text: 'hello', ts: '1700000002.000300', thread_ts: '1700000000.000100', ...event } },
});

describe('parseSlackEnvelope', () => {
  it('Given a button click, When parsed, Then a candidate carries the label value', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = sut(interactive({ action_id: 'q1.opt0', value: 'Alpha' }), BOT);

    // Assert
    assert.deepEqual(result, {
      kind: 'candidate',
      envelopeId: 'env-1',
      postTs: '1700000000.000100',
      threadTs: '1700000000.000100',
      candidate: {
        questionIndex: 1,
        value: 'Alpha',
        authorId: 'U-OWNER',
        authorName: '<@U-OWNER>',
        at: new Date(1700000001.0002 * 1000).toISOString(),
      },
    });
  });

  it('Given a submit click, When parsed, Then the value is the selected labels', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const state = { values: { q0: { 'q0.checks': { selected_options: [{ value: 'A' }, { value: 'B' }] } } } };

    // Act
    const result = sut(interactive({ action_id: 'q0.submit' }, { state }), BOT);

    // Assert
    assert.deepEqual(result.candidate.value, ['A', 'B']);
    assert.equal(result.candidate.questionIndex, 0);
  });

  it('Given a checkbox toggle, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = sut(interactive({ action_id: 'q0.checks' }), BOT);

    // Assert
    assert.deepEqual(result, { kind: 'ack-only', envelopeId: 'env-1' });
  });

  it('Given a p.allow button press, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = sut(interactive({ action_id: 'p.allow', value: 'allow' }), BOT);

    // Assert
    assert.deepEqual(result, { kind: 'ack-only', envelopeId: 'env-1' });
  });

  it('Given a thread message, When parsed, Then a text candidate carries the thread ts', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = sut(message({}), BOT);

    // Assert
    assert.equal(result.kind, 'candidate');
    assert.equal(result.threadTs, '1700000000.000100');
    assert.equal(result.candidate.text, 'hello');
    assert.equal(result.candidate.authorName, '<@U-OWNER>');
    assert.equal('questionIndex' in result.candidate, false);
  });

  it('Given bot, edited, own or unthreaded messages, When parsed, Then they are ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const events = [{ bot_id: 'B1' }, { subtype: 'message_changed' }, { user: BOT }, { thread_ts: undefined }];

    // Act
    const result = events.map((event) => sut(message(event), BOT));

    // Assert
    assert.deepEqual(result, events.map(() => ({ kind: 'ack-only', envelopeId: 'env-2' })));
  });

  it('Given hello and disconnect envelopes, When parsed, Then their kinds are returned', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = ['hello', 'disconnect'].map((type) => sut({ type }, BOT));

    // Assert
    assert.deepEqual(result, [{ kind: 'hello' }, { kind: 'disconnect' }]);
  });
});
