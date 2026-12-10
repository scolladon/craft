const MIN_FIELDS = 3;
const LANE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

const refuse = (reason) => new Error(`lane table refused: ${reason}`);

const parseRow = (line) => {
  const [id, project, ...task] = line.split(/\s+/);
  if (task.length === 0 || [id, project].some((field) => !field)) {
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
