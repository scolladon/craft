// Tokenless adapter for dry runs: answers each question after a fixed delay, by script or by
// option index. Selected only by an explicit `--adapter canned`.

const SECONDS = 1000;
const AUTHOR = 'canned';

const scriptedOrIndexed = (question, { script, choice }) =>
  script[question.question] ??
  (question.multiSelect
    ? [question.options[choice - 1]]
    : question.options[choice - 1]);

const nowIso = () => new Date().toISOString();

export const createCannedAdapter = ({ delayS, choice, script = {} }) => {
  let nextId = 1;

  const candidate = (questionIndex, value) => ({
    questionIndex,
    value,
    authorId: AUTHOR,
    authorName: AUTHOR,
    at: nowIso(),
  });

  const candidatesOf = ({ body }) =>
    body.questions.map((q, index) => candidate(index, scriptedOrIndexed(q, { script, choice })));

  return {
    name: 'canned',
    botId: undefined,
    post: async (lane, { kind, body }) => ({ id: `canned-${nextId++}`, laneId: lane.id, at: nowIso(), kind, body }),
    candidates: async function* (postRef) {
      const answers = candidatesOf(postRef);
      await new Promise((resolve) => setTimeout(resolve, delayS * SECONDS));
      yield* answers.map((answer) => ({ ...answer, at: nowIso() }));
    },
    settle: async () => {},
    notice: async () => {},
  };
};
