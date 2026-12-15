import { createHash } from 'node:crypto';
import { isObject } from './json.js';
import { CHANNEL_NAME } from './project.js';

const MIN_FIELDS = 3;
const LANE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

const refuse = (reason) => new Error(`lane table refused: ${reason}`);

const parseRow = (line) => {
  const [id, project, ...task] = line.split(/\s+/);
  if (task.length === 0) {
    throw refuse(`row needs ${MIN_FIELDS} fields: ${line}`);
  }
  if (!LANE_ID.test(id)) throw refuse(`invalid lane id ${id}`);
  return { id, project, task: task.join(' ') };
};

const isRow = (line) => line !== '' && !line.startsWith('#');

// Two lanes on one project and task would share a chat thread, so a reply could reach the wrong lane.
const sharesThread = (lanes, { project, task }) =>
  [...lanes.values()].some((lane) => lane.project === project && lane.task === task);

export const parseLaneTable = (text) => {
  const lanes = new Map();
  for (const line of text.split('\n').map((raw) => raw.trim()).filter(isRow)) {
    const lane = parseRow(line);
    if (lanes.has(lane.id)) throw refuse(`duplicate lane id ${lane.id}`);
    if (sharesThread(lanes, lane)) throw refuse(`duplicate project/task ${lane.project} ${lane.task}`);
    lanes.set(lane.id, lane);
  }
  if (lanes.size === 0) throw refuse('no rows');
  return lanes;
};

export const MAX_REGISTERED_LANES = 64;
export const MAX_TASK_LENGTH = 80;
export const OWNER_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

const REPO_KEY = /^[0-9a-f]{16}$/;
const TASK_SLUG = new RegExp(`^[a-z0-9][a-z0-9-]{0,${MAX_TASK_LENGTH - 1}}$`);
const LANE_ID_DIGITS = 16;

export const laneIdOf = ({ repo, project, task, owner }) =>
  `p_${createHash('sha256').update([repo, project, task, owner].join('\n')).digest('hex').slice(0, LANE_ID_DIGITS)}`;

const FIELD_CHECKS = [
  ['repo', REPO_KEY, 'repo must be 16 hex digits'],
  ['project', CHANNEL_NAME, 'project cannot name a Slack channel'],
  ['task', TASK_SLUG, 'task must be a slug'],
  ['owner', OWNER_ID, 'owner must be a slug'],
];

const fieldFails = (request, [field, shape]) => typeof request[field] !== 'string' || !shape.test(request[field]);

export const registerProblem = (request) => {
  if (!isObject(request)) return 'request must be an object';
  if (request.op !== 'register') return 'only register is accepted';
  return FIELD_CHECKS.find((check) => fieldFails(request, check))?.[2] ?? null;
};

const oldestIdle = (lanes, isBusy) => [...lanes.keys()].find((id) => !isBusy(id));

export const createLaneRegistry = ({ cap = MAX_REGISTERED_LANES, isBusy }) => {
  const lanes = new Map();

  const admit = (lane) => {
    lanes.set(lane.id, lane);
    return { lane, added: true };
  };

  const replaceOldestIdle = (lane) => {
    const evicted = oldestIdle(lanes, isBusy);
    if (evicted === undefined) return { refused: 'lane limit reached' };
    lanes.delete(evicted);
    return { ...admit(lane), evicted };
  };

  return {
    register: (fields) => {
      const lane = { id: laneIdOf(fields), project: fields.project, task: fields.task };
      if (lanes.delete(lane.id)) return { ...admit(lane), added: false };
      return lanes.size < cap ? admit(lane) : replaceOldestIdle(lane);
    },
    remove: (id) => lanes.delete(id),
  };
};
