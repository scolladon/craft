/**
 * `resolve-flags` — the reading of the text that follows `RESOLVE:` on a ledger.
 * Given/When/Then titles, Arrange-Act-Assert bodies, sut variable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResolveFlags } from '../src/resolve-flags.js';

const parsed = (config, args) => ({ ok: true, config, args });
const refused = (quoted) => ({ ok: false, reason: `the RESOLVE: line is not modelled: ${quoted}` });

const ACCEPTED = [
  ['none', ' none', parsed(null, [])],
  ['a --config', '--config fast', parsed('fast', [])],
  ['a --profile', '--profile lean', parsed(null, ['--profile', 'lean'])],
  ['a --skip', '--skip design,decisions', parsed(null, ['--skip', 'design,decisions'])],
  ['a --harness', '--harness review.cycles=2', parsed(null, ['--harness', 'review.cycles=2'])],
  ['a --policy', '--policy vcs:push=auto', parsed(null, ['--policy', 'vcs:push=auto'])],
  ['a --boundaries', '--boundaries compact', parsed(null, ['--boundaries', 'compact'])],
  ['a repeated --harness', '--harness a.b=1 --harness c.d=2',
    parsed(null, ['--harness', 'a.b=1', '--harness', 'c.d=2'])],
  ['a repeated --policy', '--policy a=auto --policy b=ask',
    parsed(null, ['--policy', 'a=auto', '--policy', 'b=ask'])],
  ['a --config between two pairs', ' --skip design  --config fast\t--profile lean ',
    parsed('fast', ['--skip', 'design', '--profile', 'lean'])],
];

for (const [label, text, expected] of ACCEPTED) {
  test(`Given ${label}, when the line is read, then its config and its pairs come back`, () => {
    const sut = parseResolveFlags;

    const result = sut(text);

    assert.deepEqual(result, expected);
  });
}

const REFUSED = [
  ['a flag with no value', '--profile'],
  ['an unknown flag', '--verbose yes'],
  ['a trailing word', '--profile lean extra'],
  ['a value that opens with --', '--profile --skip'],
  ['a second --config', '--config a --config b'],
  ['none beside a pair', 'none --profile lean'],
  ['a flag named like an object property', 'constructor x'],
  ['an empty text', ''],
  ['a text of blanks', '   '],
];

for (const [label, text] of REFUSED) {
  test(`Given ${label}, when the line is read, then it is refused and quoted`, () => {
    const sut = parseResolveFlags;

    const result = sut(text);

    assert.deepEqual(result, refused(text.trim()));
  });
}

test('Given a control character, when the line is refused, then the reason escapes it', () => {
  const sut = parseResolveFlags;

  const result = sut('--bad\u001b[2J x');

  assert.deepEqual(result, refused('--bad\\x1b[2J x'));
});

const PAIR_FLAGS = ['--profile', '--skip', '--harness', '--policy', '--boundaries'];
const SEED = 20260412;
const ROUNDS = 200;
const MAX_PAIRS = 6;

function makeRandom(seed) {
  let state = seed;
  return (bound) => {
    state = (state * 48271) % 2147483647;
    return state % bound;
  };
}

function makeSample(random) {
  const args = Array.from({ length: random(MAX_PAIRS) }, () =>
    [PAIR_FLAGS[random(PAIR_FLAGS.length)], `v${random(1000)}`]);
  const config = random(2) === 0 ? null : `c${random(1000)}`;
  const at = random(args.length + 1);
  const configPair = config === null ? [] : [['--config', config]];
  const text = [...args.slice(0, at), ...configPair, ...args.slice(at)].flat().join(' ');
  return { text: text === '' ? 'none' : text, expected: parsed(config, args.flat()) };
}

test('Given seeded lists of valid pairs, when joined and read, then each list comes back equal', () => {
  const random = makeRandom(SEED);
  const samples = Array.from({ length: ROUNDS }, () => makeSample(random));
  const sut = parseResolveFlags;

  const result = samples.map(({ text }) => sut(text));

  assert.deepEqual(result, samples.map(({ expected }) => expected));
});
