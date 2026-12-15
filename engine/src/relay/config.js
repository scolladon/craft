import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isObject } from './json.js';

const GROUP_OTHER = 0o077;
const MEMBER_ID = /^[UW][A-Z0-9]{2,}$/;
const MENTIONS = ['here', 'answerers'];
const DEFAULT_MENTION = 'here';

const refuse = reason => new Error(`config refused: ${reason}`);

const isText = value => typeof value === 'string' && value !== '';
const prefixed = prefix => value => isText(value) && value.startsWith(prefix);
const isStringMap = value => isObject(value) && Object.values(value).every(isText);
const isMemberIdList = value =>
  Array.isArray(value) && value.length > 0 && value.every(entry => typeof entry === 'string' && MEMBER_ID.test(entry));
const isMention = value => MENTIONS.includes(value);

// Only chat adapters carry a config: the canned adapter reads none.
const SCHEMAS = {
  slack: {
    appToken: prefixed('xapp-'),
    botToken: prefixed('xoxb-'),
    projects: isStringMap,
    allowList: isMemberIdList,
    mention: isMention,
  },
};

const OPTIONAL = { slack: ['projects', 'mention'] };

function assertPrivate(path, label) {
  let mode;
  try {
    mode = statSync(path).mode;
  } catch {
    throw refuse(`unreadable ${label}`);
  }
  if (mode & GROUP_OTHER) throw refuse(`group/other-accessible ${label}`);
}

// A secrets file inside a work tree can be committed by accident.
function assertOutsideRepository(path) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) throw refuse('inside a git work tree');
    if (dirname(dir) === dir) return;
  }
}

function parse(path) {
  try {
    // equivalent mutant (no encoding): JSON.parse coerces the returned Buffer to a string with the same utf8 decoding
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw refuse('unparseable file');
  }
}

function validate(raw, adapterName) {
  if (!isObject(raw)) throw refuse('config is not an object');
  const optional = OPTIONAL[adapterName];
  for (const [key, isValid] of Object.entries(SCHEMAS[adapterName])) {
    if (optional.includes(key) && raw[key] === undefined) continue;
    if (!isValid(raw[key])) {
      throw refuse(`missing or invalid key ${key}`);
    }
  }
}

export function loadConfig(path, adapterName) {
  if (!Object.hasOwn(SCHEMAS, adapterName)) throw refuse('unknown adapter');
  assertPrivate(path, 'file');
  assertPrivate(dirname(path), 'dir');
  assertOutsideRepository(path);
  const raw = parse(path);
  validate(raw, adapterName);
  return Object.freeze({ mention: DEFAULT_MENTION, ...raw });
}
