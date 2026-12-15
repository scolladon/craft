import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { askBody } from '../../../src/relay/answer-mapping.js';
import { EXPIRED_NOTICE, REPLY_GRAMMAR } from '../../../src/relay/core.js';
import {
  escapeMrkdwn,
  HERE_MENTION,
  mentionOf,
  parseSlackEnvelope,
  renderSlackAsk,
  renderSlackRoot,
  renderSlackSettled,
  titleOf,
} from '../../../src/relay/adapters/slack-wire.js';

const LANE = { id: 'a', project: 'craft', task: 'task one' };
const TITLE = 'craft · task one';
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
    const result = JSON.stringify(sut(LANE, ask, HERE_MENTION));

    // Assert
    for (const wanted of ['Pick one?', 'Alpha', 'Beta', 'craft', 'task one']) assert.ok(result.includes(wanted), wanted);
    for (const secret of ['SECRET-DESC', 'sid-SECRET', 'SECRET-BODY']) assert.equal(result.includes(secret), false, secret);
  });

  it('Given a question containing <!channel>, When rendered, Then it is escaped', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Hey <!channel> & co', ['A'])]));

    // Act
    const result = JSON.stringify(sut(LANE, ask, HERE_MENTION));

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
    const result = mrkdwnObjects(sut(LANE, ask, HERE_MENTION));

    // Assert
    assert.equal(result.filter((object) => object.text.includes('@here')).length, 2);
    assert.deepEqual(result.map((object) => object.verbatim), result.map(() => true));
  });

  it('Given question and answer text holding bare mentions, When settled is rendered, Then every mrkdwn object is verbatim', () => {
    // Arrange
    const sut = renderSlackSettled;
    const ask = askOf(questionPayload([question(SESSION_TEXT, ['A'])]));

    // Act
    const result = mrkdwnObjects(sut(TITLE, ask, { answered: [{ value: SESSION_TEXT, authorName: '<@U-1>' }] }));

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
    const result = sut(LANE, ask, HERE_MENTION);

    // Assert
    const actions = result.blocks.find((block) => block.type === 'actions');
    assert.equal(actions.block_id, 'q0');
    assert.deepEqual(actions.elements.map((element) => element.action_id), ['q0.opt0', 'q0.opt1']);
    assert.equal(actions.elements[1].value, long);
    assert.equal(actions.elements[1].text.text.length, 75);
    assert.equal(result.text, '<!here> craft · task one: Q?');
  });

  it('Given a multi-select question, When rendered, Then it holds checkboxes and a Submit button', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Q?', ['A', 'B'], true)]));

    // Act
    const result = sut(LANE, ask, HERE_MENTION);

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
    const single = JSON.stringify(sut(LANE, one, HERE_MENTION));
    const multiple = JSON.stringify(sut(LANE, many, HERE_MENTION));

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
    const answered = sut(TITLE, ask, { answered: [winner] });
    const expired = sut(TITLE, ask, { expired: true });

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

describe('slack render shapes', () => {
  const mrkdwn = (text) => ({ type: 'mrkdwn', text, verbatim: true });

  it('Given a single-select question, When rendered, Then the exact blocks are produced', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Q?', ['A'])]));

    // Act
    const result = sut(LANE, ask, HERE_MENTION);

    // Assert
    assert.deepEqual(result, {
      text: '<!here> craft · task one: Q?',
      blocks: [
        { type: 'section', text: mrkdwn('<!here>') },
        { type: 'section', text: mrkdwn('Q?') },
        {
          type: 'actions',
          block_id: 'q0',
          elements: [{ type: 'button', action_id: 'q0.opt0', text: { type: 'plain_text', text: 'A' }, value: 'A' }],
        },
        { type: 'context', elements: [mrkdwn('reply in thread for free text')] },
      ],
    });
  });

  it('Given a multi-select question, When rendered, Then the exact controls are produced and Submit carries no value', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('Q?', ['A'], true)]));

    // Act
    const result = sut(LANE, ask, HERE_MENTION);

    // Assert
    assert.deepEqual(result.blocks[2], {
      type: 'actions',
      block_id: 'q0',
      elements: [
        { type: 'checkboxes', action_id: 'q0.checks', options: [{ text: mrkdwn('A'), value: 'A' }] },
        { type: 'button', action_id: 'q0.submit', text: { type: 'plain_text', text: 'Submit' } },
      ],
    });
  });

  it('Given winners including a null, When settled is rendered, Then null winners are skipped and lines are joined with a semicolon', () => {
    // Arrange
    const sut = renderSlackSettled;
    const ask = askOf(questionPayload([question('Q?', ['A'])]));
    const first = { value: 'A', authorName: '<@U-1>' };
    const second = { value: 'B', authorName: '<@U-2>' };

    // Act
    const result = sut(TITLE, ask, { answered: [first, null, second] });

    // Assert
    assert.deepEqual(result, {
      text: 'craft · task one: answered by <@U-1>: A; answered by <@U-2>: B',
      blocks: [
        { type: 'section', text: mrkdwn('Q?') },
        { type: 'section', text: mrkdwn('answered by <@U-1>: A') },
        { type: 'section', text: mrkdwn('answered by <@U-2>: B') },
      ],
    });
  });
});

describe('parseSlackEnvelope boundaries', () => {
  const ACK = { kind: 'ack-only', envelopeId: 'env-1' };

  it('Given action ids with a prefix, a suffix or a non-digit index, When parsed, Then each is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const ids = ['xq0.opt0', 'q0.opt0x', 'qA.opt0', 'q0.optA', 'q0.opt', 'xq0.submit', 'q0.submitx', 'qA.submit', 'q0.checks'];

    // Act
    const result = ids.map((id) => sut(interactive({ action_id: id, value: 'v' }), BOT));

    // Assert
    assert.deepEqual(result, ids.map(() => ACK));
  });

  it('Given two-digit indexes, When parsed, Then the whole number is read', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const state = { values: { q12: { 'q12.checks': { selected_options: [{ value: 'A' }] } } } };

    // Act
    const option = sut(interactive({ action_id: 'q12.opt34', value: 'A' }), BOT);
    const submit = sut(interactive({ action_id: 'q12.submit' }, { state }), BOT);

    // Assert
    assert.equal(option.candidate.questionIndex, 12);
    assert.equal(submit.candidate.questionIndex, 12);
    assert.deepEqual(submit.candidate.value, ['A']);
  });

  const submitWith = (state) => interactive({ action_id: 'q0.submit' }, state === undefined ? {} : { state });

  it('Given a submit whose state is missing at each level, When parsed, Then the value is an empty list', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const states = [undefined, {}, { values: {} }, { values: { q0: {} } }, { values: { q0: { 'q0.checks': {} } } }];

    // Act
    const result = states.map((state) => sut(submitWith(state), BOT).candidate.value);

    // Assert
    assert.deepEqual(result, states.map(() => []));
  });

  it('Given an events_api envelope without payload or event, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const envelopes = [
      { envelope_id: 'env-1', type: 'events_api' },
      { envelope_id: 'env-1', type: 'events_api', payload: {} },
    ];

    // Act
    const result = envelopes.map((envelope) => sut(envelope, BOT));

    // Assert
    assert.deepEqual(result, envelopes.map(() => ACK));
  });

  it('Given an event that is not a message, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;

    // Act
    const result = sut(message({ type: 'reaction_added' }), BOT);

    // Assert
    assert.deepEqual(result, { kind: 'ack-only', envelopeId: 'env-2' });
  });

  it('Given an unknown envelope type carrying a valid message payload, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const envelope = { ...message({}), type: 'slash_commands' };

    // Act
    const result = sut(envelope, BOT);

    // Assert
    assert.deepEqual(result, { kind: 'ack-only', envelopeId: 'env-2' });
  });
});

describe('parseSlackEnvelope without actions', () => {
  it('Given an interactive envelope with no actions, When parsed, Then it is ack-only', () => {
    // Arrange
    const sut = parseSlackEnvelope;
    const envelope = { envelope_id: 'env-1', type: 'interactive', payload: { type: 'view_submission' } };

    // Act
    const result = sut(envelope, BOT);

    // Assert
    assert.deepEqual(result, { kind: 'ack-only', envelopeId: 'env-1' });
  });
});

describe('slack mentions', () => {
  const ALPHABET = ['<', '>', '&', '@', '!', '#', '|', 'a', 'b', 'Z', ' '];
  const seeded = (seed) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const textOf = (random) => Array.from({ length: 1 + Math.floor(random() * 12) }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join('');
  // plain_text (button labels) is never parsed by Slack for mentions: a value is an action payload, never rendered: only text Slack may parse is checked.
  const parsedTexts = (node) => {
    if (typeof node === 'string') return [node];
    if (node === null || typeof node !== 'object') return [];
    if (node.type === 'plain_text' || node.type === 'button') return [];
    return Object.entries(node).filter(([key]) => key !== 'value').flatMap(([, child]) => parsedTexts(child));
  };
  const LIVE_MARKER = /<[@!#]/;

  it('Given an allow-list and no or the here mention, When the mention is built, Then it is the here mention', () => {
    // Arrange
    const sut = mentionOf;
    const allowList = ['U01', 'W02'];

    // Act
    const result = [sut({ allowList }), sut({ allowList, mention: 'here' })];

    // Assert
    assert.deepEqual(result, ['<!here>', '<!here>']);
  });

  it('Given mention answerers and a repeated member, When the mention is built, Then each member appears once', () => {
    // Arrange
    const sut = mentionOf;

    // Act
    const result = sut({ allowList: ['U01', 'W02', 'U01'], mention: 'answerers' });

    // Assert
    assert.equal(result, '<@U01> <@W02>');
  });

  it('Given a three-question ask, When rendered with a mention, Then one mention block leads the post and the text starts with the mention', () => {
    // Arrange
    const sut = renderSlackAsk;
    const ask = askOf(questionPayload([question('A?', ['x']), question('B?', ['y']), question('C?', ['z'])]));

    // Act
    const result = sut(LANE, ask, '<@U01>');

    // Assert
    assert.deepEqual(result.blocks[0], { type: 'section', text: { type: 'mrkdwn', text: '<@U01>', verbatim: true } });
    assert.equal(JSON.stringify(result.blocks).split('<@U01>').length - 1, 1);
    assert.ok(result.text.startsWith('<@U01> craft · task one: A?'));
  });

  it('Given the root, the settled render and the expiry, When rendered, Then none holds <!here> or a member mention other than answered by', () => {
    // Arrange
    const ask = askOf(questionPayload([question('Q?', ['A'])]));

    // Act
    const result = JSON.stringify([
      renderSlackRoot(LANE),
      renderSlackSettled(TITLE, ask, { answered: [{ value: 'A', authorName: '<@U-1>' }] }),
      renderSlackSettled(TITLE, ask, { expired: true }),
    ]);

    // Assert
    assert.equal(result.includes('<!here>'), false);
    assert.deepEqual([...new Set(result.match(/<@[^>]*>/g))], ['<@U-1>']);
  });

  it('Given a lane whose project and task hold <!channel> and <@U1>, When root, ask and settled are rendered, Then those markers appear only escaped', () => {
    // Arrange
    const lane = { id: 'a', project: '<!channel>', task: '<@U1>' };
    const ask = askOf(questionPayload([question('Q?', ['A'])]));

    // Act
    const root = renderSlackRoot(lane).text;
    const posted = renderSlackAsk(lane, ask, HERE_MENTION).text;
    const settled = renderSlackSettled(titleOf(lane), ask, { expired: true }).text;

    // Assert
    assert.equal(root, '&lt;!channel&gt; · &lt;@U1&gt;');
    assert.equal(posted, '<!here> &lt;!channel&gt; · &lt;@U1&gt;: Q?');
    assert.equal(settled.startsWith('&lt;!channel&gt; · &lt;@U1&gt;: '), true);
  });

  it('Given 300 seeded random questions, labels, projects and tasks, When rendered, Then no string outside the mention holds <@, <! or <#', () => {
    // Arrange
    const random = seeded(7);
    const offenders = [];

    // Act
    for (let round = 0; round < 300; round++) {
      const lane = { id: 'a', project: textOf(random), task: textOf(random) };
      const ask = askOf(questionPayload([question(textOf(random), [textOf(random)], round % 2 === 0)]));
      const posted = renderSlackAsk(lane, ask, HERE_MENTION);
      const outside = [
        ...parsedTexts(renderSlackRoot(lane)),
        ...parsedTexts(posted.blocks.slice(1)),
        posted.text.slice(HERE_MENTION.length),
        ...parsedTexts(renderSlackSettled(titleOf(lane), ask, { expired: true })),
      ];
      offenders.push(...outside.filter((text) => LIVE_MARKER.test(text)));
    }

    // Assert
    assert.deepEqual(offenders, []);
  });
});
