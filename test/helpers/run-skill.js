'use strict';
const fs = require('node:fs');
const path = require('node:path');

const RUN_SKILL_DIR = path.resolve(__dirname, '..', '..', 'skills', 'run');
const CORE_FILE = 'SKILL.md';
const FILE_OF = {
  core: CORE_FILE,
  resolve: 'resolve.md',
  load: 'load.md',
  rebuild: 'rebuild.md',
  done: 'done.md',
};

const readFile = (file) => fs.readFileSync(path.join(RUN_SKILL_DIR, file), 'utf8');

function readRunSkill(section) {
  if (!Object.hasOwn(FILE_OF, section)) throw new TypeError(`unknown run skill section: ${section}`);
  return readFile(FILE_OF[section]);
}

function readWholeRunSkill() {
  const sections = fs.readdirSync(RUN_SKILL_DIR).filter((file) => file.endsWith('.md') && file !== CORE_FILE).sort();
  return [CORE_FILE, ...sections].map(readFile).join('\n');
}

module.exports = { readRunSkill, readWholeRunSkill };
