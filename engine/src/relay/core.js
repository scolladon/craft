export const AUTHORITY = Object.freeze({ ALLOWED: 'allowed', IGNORED: 'ignored', OWN: 'own' });

export const EXPIRED_NOTICE = 'expired — answer in the session';
export const ALREADY_ANSWERED_PREFIX = 'already answered by ';
export const REPLY_GRAMMAR =
  'Reply with an option number, a label or free text; several choices: 1,3; several questions: one line each, Q1: <answer>';
export const UNROUTABLE_NOTICE = 'Reply not taken: use the buttons, or answer when only one ask is open here.';

const INDEX = /^\d+$/;
const INDEX_LIST = /^\d+(\s*,\s*\d+)*$/;
const QUESTION_LINE = /^\s*Q(\d+)\s*:\s?(.*)$/i;

export function authorise(authorId, { allowList, botId }) {
  const author = String(authorId);
  if (botId !== undefined && author === String(botId)) return AUTHORITY.OWN;
  if (allowList.map(String).includes(author)) return AUTHORITY.ALLOWED;
  return AUTHORITY.IGNORED;
}

export const openAsk = questionCount => ({
  winners: Array(questionCount).fill(null),
  expired: false,
});

export const expire = state => ({ ...state, expired: true });

export const isSettled = state => state.winners.every(winner => winner !== null);

export function settle(state, candidate) {
  if (state.expired) return { state, notice: EXPIRED_NOTICE };
  const incumbent = state.winners[candidate.questionIndex];
  if (incumbent) return { state, notice: `${ALREADY_ANSWERED_PREFIX}${incumbent.authorName}` };
  const winners = state.winners.map((current, index) =>
    index === candidate.questionIndex ? candidate : current,
  );
  return { state: { ...state, winners }, winner: candidate };
}

function parseOne(text, question) {
  const { options, multiSelect } = question;
  const wrap = label => (multiSelect ? [label] : label);
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (INDEX.test(trimmed)) {
    const label = options[Number(trimmed) - 1];
    if (label !== undefined) return wrap(label);
  }
  if (multiSelect && INDEX_LIST.test(trimmed)) {
    const labels = trimmed.split(',').map(part => options[Number(part.trim()) - 1]);
    if (labels.every(label => label !== undefined)) return labels;
  }
  const byName = options.find(label => label.toLowerCase() === trimmed.toLowerCase());
  return byName !== undefined ? wrap(byName) : text;
}

function parseMany(text, questions) {
  const found = new Map();
  for (const line of text.split('\n')) {
    const match = QUESTION_LINE.exec(line);
    const index = match ? Number(match[1]) - 1 : -1;
    if (index < 0 || index >= questions.length || found.has(index)) continue;
    const value = parseOne(match[2], questions[index]);
    if (value !== null) found.set(index, value);
  }
  return [...found].map(([questionIndex, value]) => ({ questionIndex, value }));
}

const INVALID = Object.freeze({ kind: 'invalid' });

export function parseReply(text, questions) {
  if (questions.length === 1) {
    const value = parseOne(text, questions[0]);
    return value === null ? INVALID : { kind: 'answers', answers: [{ questionIndex: 0, value }] };
  }
  const answers = parseMany(text, questions);
  return answers.length === 0 ? INVALID : { kind: 'answers', answers };
}
