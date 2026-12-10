import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ENGINE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RELAY_DIR = join(ENGINE_DIR, 'src', 'relay');
const BIN_DIR = join(ENGINE_DIR, 'bin');

const FROM_CLAUSE_PATTERN = /from\s+['"]([^'"]+)['"]/g;
const SIDE_EFFECT_IMPORT_PATTERN = /import\s+['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT_PATTERN = /import\(\s*['"]([^'"]+)['"]\s*\)/g;

const extractSpecifiers = (sourceText) =>
  [FROM_CLAUSE_PATTERN, SIDE_EFFECT_IMPORT_PATTERN, DYNAMIC_IMPORT_PATTERN]
    .flatMap((pattern) => [...sourceText.matchAll(pattern)])
    .map((match) => match[1]);

const relaySources = () =>
  readdirSync(RELAY_DIR, { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => join(RELAY_DIR, name));

const relayBins = () =>
  readdirSync(BIN_DIR)
    .filter((name) => /^relay-.*\.js$/.test(name))
    .map((name) => join(BIN_DIR, name));

const isAllowed = (file, specifier) => {
  if (specifier.startsWith('node:')) return true;
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return false;
  return resolve(dirname(file), specifier).startsWith(`${RELAY_DIR}/`);
};

const offendersOf = (file) =>
  extractSpecifiers(readFileSync(file, 'utf8'))
    .filter((specifier) => !isAllowed(file, specifier))
    .map((specifier) => `${file}: ${specifier}`);

describe('relay import boundary', () => {
  it('Given the relay sources and relay bins, When their import specifiers are read, Then each starts with node: or resolves inside engine/src/relay', () => {
    // Arrange
    const sut = offendersOf;

    // Act
    const result = [...relaySources(), ...relayBins()].flatMap(sut);

    // Assert
    assert.deepEqual(result, []);
  });

  it('Given engine/src/relay, When enumerated, Then it holds at least one module', () => {
    // Arrange
    const sut = relaySources;

    // Act
    const result = sut();

    // Assert
    assert.ok(result.length > 0);
  });
});
