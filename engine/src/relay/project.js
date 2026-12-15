import { createHash } from 'node:crypto';
import { basename, dirname } from 'node:path';

export const CHANNEL_NAME = /^[a-z0-9][a-z0-9_-]{0,79}$/;

const MAX_NAME_LENGTH = 80;
const REPO_KEY_LENGTH = 16;
const GIT_DIR = '.git';
const BARE_SUFFIX = /\.git$/;

export const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, MAX_NAME_LENGTH);

export const projectOf = (commonDir) => {
  if (basename(commonDir) === GIT_DIR) return slug(basename(dirname(commonDir)));
  return slug(basename(commonDir).replace(BARE_SUFFIX, ''));
};

export const repoKeyOf = (realCommonDir) =>
  createHash('sha256').update(realCommonDir).digest('hex').slice(0, REPO_KEY_LENGTH);
