// Pure Slack wire formats: render asks as Block Kit, parse Socket Mode envelopes.
// Model-written text is escaped so it cannot form mentions; chat text stays data.

import { MULTI_SELECT_SEPARATOR } from '../answer-mapping.js';
import { EXPIRED_NOTICE, REPLY_GRAMMAR } from '../core.js';

const BUTTON_TEXT_MAX = 75;
const MS_PER_S = 1000;
const OPTION_ACTION = /^q(\d+)\.opt\d+$/;
const SUBMIT_ACTION = /^q(\d+)\.submit$/;
const FREE_TEXT_HINT = 'reply in thread for free text';

export const escapeMrkdwn = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export const HERE_MENTION = '<!here>';

export const mentionOf = ({ allowList, mention }) =>
  mention === 'answerers' ? [...new Set(allowList)].map((id) => `<@${id}>`).join(' ') : HERE_MENTION;

export const titleOf = (lane) => `${lane.project} · ${lane.task}`;
// verbatim: without it Slack turns a bare @here, a channel name or a URL in model text into a live mention or link.
const mrkdwn = (text) => ({ type: 'mrkdwn', text, verbatim: true });
const section = (text) => ({ type: 'section', text: mrkdwn(text) });
const plain = (text) => ({ type: 'plain_text', text });

export const renderSlackRoot = (lane) => ({ text: escapeMrkdwn(titleOf(lane)) });

const button = (actionId, label, value) => ({
  type: 'button',
  action_id: actionId,
  text: plain(label.slice(0, BUTTON_TEXT_MAX)),
  ...(value === undefined ? {} : { value }),
});

const questionControls = (question, index) => {
  const block_id = `q${index}`;
  if (!question.multiSelect) {
    return { type: 'actions', block_id, elements: question.options.map((label, n) => button(`q${index}.opt${n}`, label, label)) };
  }
  const checks = {
    type: 'checkboxes',
    action_id: `q${index}.checks`,
    options: question.options.map((label) => ({ text: mrkdwn(escapeMrkdwn(label)), value: label })),
  };
  return { type: 'actions', block_id, elements: [checks, button(`q${index}.submit`, 'Submit')] };
};

const questionBlocks = (questions) => [
  ...questions.flatMap((question, index) => [section(escapeMrkdwn(question.question)), questionControls(question, index)]),
  { type: 'context', elements: [mrkdwn(questions.length > 1 ? `${FREE_TEXT_HINT} — ${escapeMrkdwn(REPLY_GRAMMAR)}` : FREE_TEXT_HINT)] },
];

const firstLine = (ask) => ask.body.questions[0].question;

export const renderSlackAsk = (lane, ask, mention) => ({
  text: `${mention} ${escapeMrkdwn(titleOf(lane))}: ${escapeMrkdwn(firstLine(ask))}`,
  blocks: [section(mention), ...questionBlocks(ask.body.questions)],
});

const labelOf = (value) => (Array.isArray(value) ? value.join(MULTI_SELECT_SEPARATOR) : String(value));

const answerLines = (winners) =>
  winners.filter((winner) => winner !== null).map((winner) => `answered by ${winner.authorName}: ${escapeMrkdwn(labelOf(winner.value))}`);

export const renderSlackSettled = (title, ask, outcome) => {
  // The author mention is relay-built and must stay live; only the label is model/chat text.
  const lines = outcome.expired ? [EXPIRED_NOTICE] : answerLines(outcome.answered);
  return {
    text: `${escapeMrkdwn(title)}: ${lines.join('; ')}`,
    blocks: [section(escapeMrkdwn(firstLine(ask))), ...lines.map(section)],
  };
};

export const isoOfTs = (ts) => new Date(Number(ts) * MS_PER_S).toISOString();
const ackOnly = (envelopeId) => ({ kind: 'ack-only', envelopeId });
const authorOf = (id) => ({ authorId: id, authorName: `<@${id}>` });

const selectedLabels = (payload, index) =>
  (payload.state?.values?.[`q${index}`]?.[`q${index}.checks`]?.selected_options ?? []).map((option) => option.value);

const answerOf = (action, payload) => {
  const option = OPTION_ACTION.exec(action.action_id);
  if (option) return { questionIndex: Number(option[1]), value: action.value };
  const submit = SUBMIT_ACTION.exec(action.action_id);
  if (submit) return { questionIndex: Number(submit[1]), value: selectedLabels(payload, submit[1]) };
  return null;
};

const parseInteractive = (envelope) => {
  const { payload } = envelope;
  const action = payload.actions?.[0];
  const answer = action && answerOf(action, payload);
  if (!answer) return ackOnly(envelope.envelope_id);
  const postTs = payload.container.message_ts;
  return {
    kind: 'candidate',
    envelopeId: envelope.envelope_id,
    postTs,
    threadTs: payload.container.thread_ts ?? postTs,
    candidate: { ...answer, ...authorOf(payload.user.id), at: isoOfTs(action.action_ts) },
  };
};

const isHumanThreadReply = (event, botId) =>
  event?.type === 'message' && !event.subtype && !event.bot_id && event.user !== botId && Boolean(event.thread_ts);

const parseEvent = (envelope, botId) => {
  const event = envelope.payload?.event;
  if (!isHumanThreadReply(event, botId)) return ackOnly(envelope.envelope_id);
  return {
    kind: 'candidate',
    envelopeId: envelope.envelope_id,
    postTs: event.ts,
    threadTs: event.thread_ts,
    candidate: { text: event.text, ...authorOf(event.user), at: isoOfTs(event.ts) },
  };
};

export const parseSlackEnvelope = (envelope, botId) => {
  if (envelope.type === 'hello') return { kind: 'hello' };
  if (envelope.type === 'disconnect') return { kind: 'disconnect' };
  if (envelope.type === 'interactive') return parseInteractive(envelope);
  if (envelope.type === 'events_api') return parseEvent(envelope, botId);
  return ackOnly(envelope.envelope_id);
};
