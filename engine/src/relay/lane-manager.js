import { rmSync } from 'node:fs';
import { laneSocketPath } from './home.js';
import { createLaneRegistry } from './lanes.js';
import { closeServer } from './sockets.js';

const LANE_UNAVAILABLE = 'lane unavailable';

// Registered lanes come and go while the daemon runs. A lane is in `slots` from the moment it is
// admitted; `retiring` holds a lane whose socket is still being torn down, so a lane that registers
// again waits for that teardown instead of having its fresh socket unlinked by it.
export const createLaneManager = ({ relay, adapter, log, sockDir, laneCap, listen }) => {
  const slots = new Map();
  const retiring = new Map();

  // Every lane the registry holds has its slot: both are set, and both are dropped, in one synchronous step.
  const isBusy = (id) => {
    const slot = slots.get(id);
    return !slot.listening || slot.context.sockets.size > 0 || !relay.isIdle(id);
  };
  const registry = createLaneRegistry({ cap: laneCap, isBusy });

  // The lane was picked idle in this same synchronous step, so no client is connected to it.
  const tearDown = async (id, slot) => {
    await closeServer(await slot.ready);
    rmSync(laneSocketPath(sockDir, id), { force: true });
    await adapter.forget?.(id);
    log(`evicted lane=${id}`);
  };

  const retire = (id) => {
    const slot = slots.get(id);
    slots.delete(id);
    const done = tearDown(id, slot)
      .catch((error) => log(`evict-failed lane=${id} error=${error.message}`))
      // equivalent mutant (delete removed): only memory differs. A finished teardown kept here is a settled promise, and waiting on it changes no outcome.
      .finally(() => retiring.delete(id));
    retiring.set(id, done);
    return done;
  };

  const open = async (slot, lane, waitFor) => {
    await Promise.all(waitFor);
    const server = await listen(slot.context);
    slot.listening = true;
    log(`registered lane=${lane.id} project=${lane.project} task=${lane.task}`);
    return server;
  };

  const admit = (lane, evictedId) => {
    const waitFor = [retiring.get(lane.id), evictedId === undefined ? undefined : retire(evictedId)];
    const slot = { context: { relay, log, lane, sockets: new Set() }, listening: false };
    slot.ready = open(slot, lane, waitFor);
    slots.set(lane.id, slot);
    return slot;
  };

  const forgetFailed = (id, slot, error) => {
    if (slots.get(id) === slot) {
      // equivalent mutant (slots.delete removed): only memory differs. The registry forgets the lane too, so the stale slot is never looked up.
      slots.delete(id);
      registry.remove(id);
    }
    log(`register-failed lane=${id} error=${error.message}`);
    return { refused: LANE_UNAVAILABLE };
  };

  const register = async (fields) => {
    const outcome = registry.register(fields);
    if (outcome.refused) return { refused: outcome.refused };
    const { lane } = outcome;
    const slot = outcome.added ? admit(lane, outcome.evicted) : slots.get(lane.id);
    try {
      await slot.ready;
      return { id: lane.id };
    } catch (error) {
      return forgetFailed(lane.id, slot, error);
    }
  };

  const close = async () => {
    const settled = await Promise.allSettled([...slots.values()].map((slot) => slot.ready));
    await Promise.all(retiring.values());
    for (const slot of slots.values()) for (const socket of slot.context.sockets) socket.destroy();
    const servers = settled.filter((outcome) => outcome.status === 'fulfilled').map((outcome) => outcome.value);
    await Promise.all(servers.map(closeServer));
  };

  return { register, close };
};
