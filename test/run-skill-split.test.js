'use strict';
const { test } = require('node:test');
const { assertIncludesAll, sliceProse } = require('./helpers/region-slice');
const { readRunSkill } = require('./helpers/run-skill');

const SKILL_STEP_START = /^2\. \*\*Resolve the skill\*\*/;
const EXECUTION_STEP_START = /^3\. \*\*Resolve execution\*\*/;

const readSkillStep = () => sliceProse(readRunSkill('core'), SKILL_STEP_START, EXECUTION_STEP_START);

test('Given walk step 2, when a craft-native procedure is opened, then it is printed and never loaded through the Skill tool', () => {
  const sut = readSkillStep();

  assertIncludesAll(sut, [
    'scripts/skill-text.sh" <id>',
    '- `craft:<id>`: print the skill',
    'Never load it through the Skill tool',
    'where `skill-text.sh` exits 1',
  ]);
});

test('Given walk step 2, when a procedure has another namespace, then the Skill tool opens it', () => {
  const sut = readSkillStep();

  assertIncludesAll(sut, ['Any other namespace: invoke it with the Skill tool']);
});
