/**
 * Bounded-work clock shared by the guard tests. It reads the process CPU time,
 * not the wall clock: a loaded host stretches wall time several times over
 * while the work the guard does stays the same.
 */

// Far below the host's ~30 s hook timeout yet loose enough for coverage-instrumented CI runs.
export const MAX_ELAPSED_MS = 3000;

const MICROSECONDS_PER_MS = 1000;

/**
 * @template T
 * @param {() => T} work
 * @returns {{ result: T, elapsed: number }} the work's result and the CPU time it took, in ms
 */
export const timed = work => {
  const start = process.cpuUsage();
  const result = work();
  const { user, system } = process.cpuUsage(start);
  return { result, elapsed: (user + system) / MICROSECONDS_PER_MS };
};
