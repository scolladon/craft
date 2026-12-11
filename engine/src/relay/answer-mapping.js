// Pure mapping between a Claude Code hook payload and the relay's wire shapes.
// Chat text is data: only a chosen label or a free-text answer ever reaches the session.

import { createHash } from 'node:crypto';

export const MULTI_SELECT_SEPARATOR = ', ';

const ASK_TOOL = 'AskUserQuestion';

// An expired ask hook falls through to a PermissionRequest for the ask itself; relaying
// that would let an `allow` release the question with no answer, so the person gets it.
export const isRelayable = (payload) =>
  payload.tool_name === ASK_TOOL && payload.hook_event_name === 'PreToolUse';

const toQuestion = (question) => ({
  question: question.question,
  options: question.options.map((option) => option.label),
  multiSelect: question.multiSelect === true,
});

export const askBody = (payload) => ({ questions: payload.tool_input.questions.map(toQuestion) });

// Content-keyed, not tool_use_id-keyed: a session restarted mid-wait re-issues the
// same ask under a new tool_use_id and must reattach instead of posting twice.
export const dedupeKey = (payload) =>
  `${payload.session_id}:${createHash('sha256')
    .update(JSON.stringify(askBody(payload)))
    .digest('hex')
    .slice(0, 16)}`;

const joinChoice = (choice) =>
  Array.isArray(choice) ? choice.join(MULTI_SELECT_SEPARATOR) : String(choice);

export const toAskHookOutput = (payload, answers) => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'allow',
    updatedInput: {
      ...payload.tool_input,
      answers: Object.fromEntries(
        Object.entries(answers).map(([question, choice]) => [question, joinChoice(choice)]),
      ),
    },
  },
});
