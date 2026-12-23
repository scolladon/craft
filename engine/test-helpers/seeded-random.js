/**
 * `seeded-random` — a reproducible generator for the tests that draw random inputs.
 */

export function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

export const oneOf = (items, random) => items[Math.floor(random() * items.length)];
