'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { FROM_TOP, TO_END, sliceProse } = require('./helpers/region-slice');

const ROOT = path.resolve(__dirname, '..');
const PREAMBLE = /^## Preamble/;
const PROCEDURE = /^## Procedure/;
const STEP_1 = /^1\. \*\*Triage/;
const STEP_2 = /^2\. \*\*Escalated candidates/;
const STEP_3 = /^3\. \*\*No escalated/;
const STEP_4 = /^4\. \*\*Cross-candidate/;
const STEP_5 = /^5\. Author each/;
const STEP_6 = /^6\. \*\*Scope-fold/;
const FOUND_GAP = /^## Found gap/;
const PRINT_SKILL = '"${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/scripts/skill-text.sh" decisions';
const RETIRED_TOKEN = 'DOCTRINE-HARVEST';
const RETIRED_STEP = '2b.';
const ADOPT_TOKENS = [
  '`R-NNN`',
  '`PRECEDENT(R-NNN)`',
  '`DOCTRINE(D-<n>)`',
  '`OWNER(<public line>)`',
  '`PRINCIPLE(<rule in a few words>)`',
  '`PATTERN(<repo path>)`',
  '`BRIEF(<words>)`',
  '`no trade-off: <reason>`',
  '`REFERENCE(<pin row>)`',
];

const skill = () => fs.readFileSync(path.join(ROOT, 'skills', 'decisions', 'SKILL.md'), 'utf8');
const foundGap = () => fs.readFileSync(path.join(ROOT, 'skills', 'decisions', 'found-gap.md'), 'utf8');
const runRecordSpec = () =>
  fs.readFileSync(path.join(ROOT, 'docs', 'contributing', 'specs', 'run-record.md'), 'utf8');

test('Given the decisions skill step 1, when read, then it asks on the contract block test alone and adopts the rest', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_1, STEP_2);

  assert.ok(result.includes("the escalation test of this phase's contract block"));
  assert.ok(result.includes('A choice no source covers is adopted, unless (d) fires.'));
  assert.equal(result.includes('that no ruling or doctrine entry covers'), false);
});

const TRIAGE_RULES = [
  ['the mark of a level is only a proposal', 'The `Level:` of a row is a proposal. Judge it from the alternatives, not from the mark: name what a consumer can observe that differs between them.'],
  ['a nameable difference is not mechanics', 'When you can name one, the row is not `mechanics`.'],
  ['doubt takes the first level', 'In doubt, take the level the contract block lists first.'],
  ['a row with no level is judged the same way', 'A row with no level, as in an older doc, or with another word, gets its level the same way.'],
  ['(a) and (b) hold on any level', 'Both hold on a row of any level.'],
  ['a settled departure from the reference is no conflict', 'A departure from the reference that a ruling, a precedent or a doctrine entry already settles is not a conflict (a).'],
  ['(b) is what a revert would not undo', '(b) means that reverting the PR would not undo it (a release, a support floor, an external send, a deletion).'],
  ['a public change alone is not irreversible', 'A change of a public surface alone is not (b).'],
  ['(c) fires only on a story row', '(c) fires only on a `story` row.'],
  ['a question under (c) names both values', 'A question under (c) names both values and the options that win on them.'],
  ['an antagonism it cannot word is not (c)', 'When you cannot write that sentence, (c) does not fire.'],
  ['(d) fires on what others consume', '(d) fires on a `story` or `contract` row that adds, changes or removes something others consume.'],
  ['a ranking source covers (d)', 'Any source of the table below that ranks the options with the recommended pick covers it.'],
  ['no trade-off never covers (d)', '`no trade-off` names no source, so it never covers (d).'],
  ['a mechanics row with clashing values is adopted', 'A `mechanics` row with two clashing values is adopted on its recommendation.'],
  ['an unranked mechanics row has its basis', 'When no source ranks it, its basis is `no trade-off: no consumer can observe the pick`.'],
  ['a pinned row counts only when the reference was run', "A pinned row covers a candidate only when the design doc's matrix shows what the reference did when it was run."],
  ['a pinned row covers a requirements row too', 'It covers a row of the requirements doc too.'],
  ['two opposite instructions rank nothing', 'Two instructions that rank the options in opposite ways rank nothing, and no lower source settles them: (c) on a `story` row, (d) on a row that changes a contract.'],
  ['a row with no recommendation is not asked for that alone', 'A row with no recommendation is not asked for that alone: pick one from the sources, or show (c) or (d).'],
  ['a reference basis names a pinned row', "a row of the design doc's pinned matrix, in a few words of that row; only with a `Reference:` line in the contract block"],
  ['a withdrawn entry covers nothing', 'A withdrawn entry covers nothing.'],
  ['a vetoed or contested pick is a conflict', 'A recommended pick the index marks as vetoed, or as contested by a live line, is a conflict (a).'],
  ['the sources are ranked', "the owner's instructions beat the notes, which beat a code pattern."],
  ['an unmatched principle does not count', 'A `PRINCIPLE` that matches no instruction or note in this session does not count.'],
  ['a key is reused only for the same question', 'Reuse a key only when the question is the same: open the cited line and compare.'],
  ['a pattern basis names a path in the register form', 'A `PATTERN` path is repo-relative, with no trailing slash, blank or bracket.'],
  ['an owner line ranks below the repository sources', "An `OWNER` line ranks as an owner's instruction, below a ruling, a precedent or a doctrine entry of the repository."],
  ['an owner line against a repository source is a conflict', 'A recommendation that follows an `OWNER` line against one of them is a conflict (a).'],
  ['an unprinted owner text does not count', 'An `OWNER` text the bin did not print in this session does not count.'],
  ['a recommendation that follows the repository is adopted', 'A recommendation that follows the repository is adopted, and cites the repository source.'],
  ['an owner basis is copied and never composed', 'a line `owner-hint` printed, copied as it stands, never composed'],
];
for (const [name, sentence] of TRIAGE_RULES) {
  test(`Given the decisions skill step 1, when read, then ${name}`, () => {
    const sut = skill();

    const result = sliceProse(sut, STEP_1, STEP_2);

    assert.ok(result.includes(sentence));
  });
}

test('Given the decisions skill step 1, when read, then it names every basis token an adopted choice may cite', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_1, STEP_2);

  assert.deepEqual(ADOPT_TOKENS.filter((token) => !result.includes(token)), []);
});

test('Given the decisions skill Procedure step 1, when read, then it guards irreversible and conflicting choices against doctrine', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_1, STEP_2);

  assert.ok(result.includes('Read the doctrine file whole'));
  assert.ok(result.includes('a covering source never overrides (a) or (b)'));
  assert.ok(result.includes('a Rule that picks another option is a conflict (a)'));
  assert.ok(result.includes('an entry it flags covers nothing'));
  assert.ok(result.includes('also with zero candidates'));
});

test('Given the decisions skill, when read, then the stated craft principle phrase is absent', () => {
  const sut = skill();

  const result = sut.includes('stated craft principle');

  assert.equal(result, false);
});

test('Given the decisions skill, when read, then the old genuine-fork escalation criterion is absent', () => {
  const sut = skill();

  const result = /GENUINE FORK|Genuine forks|No genuine forks/.test(sut);

  assert.equal(result, false);
});

test('Given the decisions skill Preamble, when read, then it resolves paths.doctrine else docs/DOCTRINE.md and treats an absent file as no entries', () => {
  const sut = skill();

  const result = sliceProse(sut, PREAMBLE, PROCEDURE);

  assert.ok(result.includes('paths.doctrine'));
  assert.ok(result.includes('docs/DOCTRINE.md'));
  assert.match(result, /absent file means no entries/);
});

test('Given the decisions skill Preamble, when read, then it loads the contract block and reads the instructions from the session', () => {
  const sut = skill();

  const result = sliceProse(sut, PREAMBLE, PROCEDURE);

  assert.ok(result.includes('contract-assemble.js'));
  assert.ok(result.includes('--descriptor-id decisions --inline'));
  assert.ok(result.includes('A non-zero exit stops the phase'));
  assert.ok(result.includes("the owner's instructions"));
});

test('Given the decisions skill Preamble, when read, then a pinned row is a seventh source with a reference line', () => {
  const sut = skill();

  const result = sliceProse(sut, PREAMBLE, PROCEDURE);

  assert.ok(result.includes('With a `Reference:` line in the contract block, a pinned row is a seventh.'));
});

test('Given the decisions skill Preamble, when read, then it prints the owner public rules and never opens their file', () => {
  const sut = skill();

  const result = sliceProse(sut, PREAMBLE, PROCEDURE);

  assert.ok(result.includes('node "${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/owner-hint.js"'));
  assert.ok(result.includes('Never print `CRAFT_USER_DOCTRINE` and never open the file it names'));
  assert.ok(result.includes('Empty stdout means there are none.'));
  assert.ok(result.includes('A line that starts with `craft-owner-hint:` is a message on stderr for the owner, never a rule.'));
});

test('Given the decisions skill, when read, then the harvest token and its step are gone', () => {
  const sut = skill();

  const result = [RETIRED_TOKEN, RETIRED_STEP].filter((retired) => sut.includes(retired));

  assert.deepEqual(result, []);
});

test('Given the run-record spec Token vocabulary region, when read, then the harvest token is gone', () => {
  const sut = runRecordSpec();

  const result = sliceProse(sut, /^## Token vocabulary/, /^## Compaction survival/);

  assert.equal(result.includes(RETIRED_TOKEN), false);
});

test('Given the decisions skill step 2, when read, then it captures how the ruling stands to the recommendation', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_2, STEP_3);

  assert.ok(result.includes('with the recommendation'));
  assert.ok(result.includes('against the recommendation'));
  assert.ok(result.includes('no recommendation'));
  assert.ok(result.includes('names both values'));
});

test('Given the decisions skill step 3, when read, then the no-op token and the adopt bases are kept', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_3, STEP_4);

  assert.ok(result.includes('NO-OP(decisions): no user-judgment decisions — <justification>'));
  assert.match(result, /No escalated candidates/);
  assert.ok(result.includes('DOCTRINE(D-<n>)'));
  assert.ok(result.includes('Adopted: <basis>.'));
});

test('Given the decisions skill step 4, when read, then an affected choice is triaged again by the same test', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_4, STEP_5);

  assert.ok(result.includes('triaged again by the same test'));
  assert.equal(result.includes('step 2b'), false);
});

const RULE_TEST_RULES = [
  ['nothing is written before every outcome is recorded', 'Until every outcome is recorded, write nothing in the tree.'],
  ['an answer is general when the rule would decide another choice', 'An answer is general when you can name another choice in this repository that the rule would decide.'],
  ['a one-off answer drafts nothing', 'Otherwise it is a one-off: draft nothing.'],
  ['a rule already stated drafts nothing', 'Draft nothing either when a live doctrine entry or an `OWNER` line already states the rule'],
  ['the way the answer stands to the recommendation plays no part', 'How the answer stands to the recommendation plays no part.'],
  ['the reason of the user is quoted', 'When the user gave a reason, quote it:'],
  ['the reason names no option', 'Cut the words that name an option, or the replay proves nothing.'],
  ['a rule holds no private fact, quoted or not', 'The title, the Trigger, the Rule and the reason of each counter-case hold no name of a person or a client, no link, no absolute path, no path outside the repository and no private fact, quoted or not.'],
  ['a private fact is left out of the paraphrase too', "When the user's words hold one, state the reason without it and without quote marks."],
  ['the breaker is spawned once for the run', '**Spawn `craft:rule-breaker` once**, with every draft of the run. No draft means no spawn.'],
  ['the key hides the pick', 'The key is the trade-off key, without its pick.'],
  ['the question hides what was proposed', 'The question does not say which test fired or what was proposed.'],
  ['answers that share a key and a pick are one case', 'Answers that share a key and a pick make one case and one ledger line.'],
  ['answers that pick apart on one key are rejected', 'When their picks differ, spawn no case for that key: its outcome is `rejected counter-case`.'],
  ['the contract print rides with another call', 'Chain the `contract-assemble.js` call to an append or a read that the step needs.'],
  ['the prompt is closed', 'The prompt holds these fields and nothing else:'],
  ['the answer stays hidden from the breaker', 'Never put the answer, the recommendation, the brief path, the design path, the run id or a ledger path in the prompt.'],
  ['the options are presented neutrally', 'The options are in alphabetical order, in one style, with no "recommended" mark'],
  ['a rule survives on replay, counter-case and scope', "A rule survives when the replay letter is the letter of the user's answer, no counter-case stands, and the scope is `repository`."],
  ['only a ruling the question named and the answer reverses rejects nothing', 'A counter-case does not stand only when the question put to the user named that ruling as the conflict and the answer reverses it.'],
  ['a ruling only the breaker found stands', 'A ruling that only the breaker found stands.'],
  ['a rule another decision of the run contradicts is rejected', 'Reject also a rule that another settled decision of this run contradicts'],
  ['no verdict is a rejection', 'A dead spawn, a missing case or an unreadable line is `no-verdict`, which is a rejection; so is each draft on a runner that cannot spawn.'],
  ['a neighbouring ruling rejects nothing', 'A ruling under `near` settles another question and rejects nothing.'],
  ['a rejected rule is not drafted again', 'A rejected rule is not drafted again in the run.'],
  ['the rejections are named', 'RULE(<key>): rejected <replay|counter-case|scope|no-verdict> — <why>'],
  ['one ledger line is written per key', '**Record** one ledger line per key'],
  ['the first failed check is named', 'When several checks fail, name the first in that order.'],
  ['the ledger line holds no private fact', 'The PR body shows a rejection, so the line follows the limit of the draft and holds no secret.'],
  ['a failed replay is told by its pick', 'For a failed replay, `<why>` names the pick, never the words of the user.'],
  ['the outcomes are recorded before any register write', 'in one append, before any register write'],
];
for (const [name, sentence] of RULE_TEST_RULES) {
  test(`Given the decisions skill step 4, when read, then ${name}`, () => {
    const sut = skill();

    const result = sliceProse(sut, STEP_4, STEP_5);

    assert.ok(result.includes(sentence));
  });
}

test('Given the decisions skill Procedure, when read, then it is session-owned but for the one spawn of step 4', () => {
  const sut = skill();

  const result = sliceProse(sut, PROCEDURE, STEP_1);

  assert.ok(result.includes('Session-owned, never delegated, except the one spawn of step 4'));
  assert.equal(result.includes('ENTIRELY'), false);
});

test('Given the decisions skill step 5, when read, then it records the trade-off and handles doctrine notes without a dialog', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_5, STEP_6);

  assert.ok(result.includes('Trade-off: <key> -> <pick>.'));
  assert.ok(result.includes('DUE('));
  assert.ok(result.includes('COUNTER('));
  assert.ok(result.includes('withdrawn — <reason>'));
  assert.ok(result.includes('until no note remains'));
});

const OWNER_DUE_RULES = [
  ['a due entry an owner line states is withdrawn as an owner rule', '`withdrawn — an owner rule; its home is the owner\'s user doctrine`'],
  ['the lines join the withdrawn entry that states the same rule', 'add the lines to the Evidence of the withdrawn entry that states the same rule'],
  ['the user doctrine file is never written', 'Never write the user doctrine file: the owner adds a line there by hand.'],
];
for (const [name, sentence] of OWNER_DUE_RULES) {
  test(`Given the decisions skill step 5, when read, then ${name}`, () => {
    const sut = skill();

    const result = sliceProse(sut, STEP_5, STEP_6);

    assert.ok(result.includes(sentence));
  });
}

test('Given the decisions skill step 5, when read, then the adopted marker carries a basis suffix', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_5, STEP_6);

  assert.ok(result.includes('Adopted: <basis>.'));
});

test('Given the decisions skill step 5, when read, then the doctrine write lints through the shim and commits on its own', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_5, STEP_6);

  assert.ok(result.includes('**Doctrine write.**'));
  assert.ok(result.includes('${CRAFT_ROOT:-${CLAUDE_PLUGIN_ROOT}}/engine/bin/doctrine-lint.js'));
  assert.ok(result.includes('docs(doctrine): D-<n> <title>'));
  assert.ok(result.includes('never delete or renumber'));
  assert.ok(result.includes('commit only when it exits 0'));
  assert.ok(result.includes('a finding that predates this write is fixed in the same commit or escalated'));
  assert.ok(result.includes('cited as doctrine evidence or counter-case'));
  assert.ok(result.includes('| R-M against R-N, cited as evidence | Evidence | Counter-cases | Rule |'));
  assert.ok(result.includes('| same pick, or R-N has no key | R-N becomes R-M, with its mark | — | kept |'));
  assert.ok(result.includes('| other pick, its rule survived step 4, and the rest no longer qualifies | R-N alone | kept | `withdrawn — replaced by D-<n>` |'));
  assert.ok(result.includes('| other pick, otherwise | R-N removed | R-M added | kept while the rest still qualifies |'));
});

const TESTED_RULE_WRITES = [
  ['each surviving rule gets its entry first', 'First write one entry per rule that survived step 4'],
  ['the ruling of a survivor carries the mark', 'as Evidence the new ruling marked tested, `R-NNN (tested)`'],
  ['an untested ruling is never marked, but for the heir of a marked one', 'Never put the mark on a ruling whose rule was not tested, except on the heir that takes over a marked ruling with the same pick.'],
  ['a survivor never marks the old entry', 'Never put its mark on the old entry'],
  ['a kept entry no longer covers the reversed question', 'When the old entry stays, narrow its Rule to what its remaining lines settle.'],
  ['a ruling a live entry already states joins it unmarked', "add the ruling to that entry's Evidence, without the mark"],
  ['a due key never reuses a rejected text', 'When this run rejected a rule for that key, never reuse its text'],
  ['a survivor is a new entry', 'A rule that survived is always a new entry, D-<n>, written as above.'],
  ['a reversed counter-case is re-pointed or dropped', 'a counter-case R-N becomes R-M, or goes when R-M agrees with the Rule'],
  ['an entry a reversal withdraws cites the reversed ruling alone', 'An entry that no longer qualifies is withdrawn, and keeps R-N alone as its Evidence'],
  ['an entry already withdrawn changes on the first row only', 'An entry that was already withdrawn changes on the first row only.'],
  ['a register line holds no private fact', 'The line may be public, so the limit of step 4 on private facts holds for every segment of it.'],
];
for (const [name, sentence] of TESTED_RULE_WRITES) {
  test(`Given the decisions skill step 5, when read, then ${name}`, () => {
    const sut = skill();

    const result = sliceProse(sut, STEP_5, STEP_6);

    assert.ok(result.includes(sentence));
  });
}

test('Given the decisions skill step 5, when read, then a reversal never cites the new ruling in a withdrawn entry', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_5, STEP_6);

  assert.equal(result.includes('R-M is cited there'), false);
});

const doctrineIntro = () =>
  sliceProse(fs.readFileSync(path.join(ROOT, 'docs', 'contributing', 'DOCTRINE.md'), 'utf8'), FROM_TOP, /^## D-1 /);
const customizingDoctrineRow = () =>
  sliceProse(
    fs.readFileSync(path.join(ROOT, 'docs', 'guides', 'customizing.md'), 'utf8'),
    /^\| \*\*doctrine\*\*/,
    /^(?!\| \*\*doctrine\*\*)/,
  );
const TESTED_RULE_DOCS = [
  ['doctrine intro', doctrineIntro],
  ['customizing guide doctrine row', customizingDoctrineRow],
];
for (const [name, read] of TESTED_RULE_DOCS) {
  test(`Given the ${name}, when read, then a new entry waits for a tested rule or an agreement, never at once`, () => {
    const sut = read();

    const result = { tested: sut.includes('(tested)'), atOnce: sut.includes('at once') };

    assert.deepEqual(result, { tested: true, atOnce: false });
  });
}

test('Given the decisions skill, when scanned, then it holds no numbered ADR id and no numbered doctrine citation', () => {
  const sut = skill();

  const numberedAdr = /ADR-\d/.test(sut);
  const numberedDoctrine = /DOCTRINE\(D-\d/.test(sut);

  const numberedRuling = /R-\d/.test(sut);
  const adrWording = /\bADRs?\b/.test(sut);

  assert.equal(numberedAdr, false);
  assert.equal(numberedRuling, false);
  assert.equal(adrWording, false);
  assert.equal(numberedDoctrine, false);
});

test('Given the decisions skill, when read, then it appends one register line per settled decision and reverses by superseding', () => {
  const sut = skill();

  const preamble = sliceProse(sut, PREAMBLE, PROCEDURE);
  const authoring = sliceProse(sut, STEP_5, STEP_6);

  assert.ok(preamble.includes('paths.rulings'));
  assert.ok(preamble.includes('docs/RULINGS.md'));
  assert.ok(authoring.includes('docs(rulings): R-NNN <statement>'));
  assert.ok(authoring.includes('Superseded by R-M: <scope>.'));
  assert.ok(authoring.includes('DECISION-REVERSAL(R-N): <scope> -> R-M'));
});

test('Given the decisions skill step 2, when read, then the question shows the recommendation of the row itself', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_2, STEP_3);

  assert.ok(result.includes("with the row's recommendation"));
});

test('Given the decisions skill step 5, when read, then only the owner reverses a ruling', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_5, STEP_6);

  assert.ok(result.includes('a line that supersedes a keyed line without keeping its key and pick is `Ruled:`, and `rulings-lint` refuses an adopted one'));
});

test('Given the decisions skill step 6, when read, then a ruling against a row revises the doc that holds it, the requirements doc first', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_6, TO_END);

  assert.ok(result.includes("deviates from a candidate row's recommendation"));
  assert.ok(result.includes('is revised BEFORE the planning phase, by a FRESH author fed the R-ids + the doc PATH'));
  assert.ok(result.includes('A design row: spawn a FRESH **craft:designer** to revise, committing `docs(design): revise <slug> against rulings <range>`'));
  assert.ok(result.includes('A requirements row: first spawn a FRESH **craft:requirements-writer**, committing `docs(requirements): revise <slug> against rulings <range>`, then the designer as for a design row'));
});

const COVERED_RULES = [
  ['an adopted contract change gets its line', 'For each adopted candidate that changes a contract others consume, append `COVERED(<key>): <level> — <what changes>` to the ledger, all of them in one call.'],
  ['the PR body marks those picks', 'The PR body marks those picks.'],
  ['the line holds the judged level', '`<level>` is the one you judged, here and in step 2; the row stays as written.'],
];
const ESCALATED_RULES = [
  ['the line comes before the question', 'Before a question is shown, append its line: `ESCALATED(<key>): <a|b|c|d> <level> — <what collides>`, one line per question.'],
  ['the key is the one of the register line', 'The key is the one the register line will hold.'],
  ['the first case in letter order is named', 'When several cases fire, name the first in letter order.'],
  ['the letters of an ask are options', 'In a row, the letters of `ASK(` are the options, never the case.'],
  ['a key gets one line', 'A key that already has its line is not appended again.'],
  ['both lines hold no private fact', 'Both tokens follow the limit of step 4 on private facts and hold no secret.'],
  ['with no run the lines go to the output', 'With no open run, list them in the final output.'],
];
const FOUND_GAP_RULES = [
  ['the run and review skills send here from any phase', 'The run and review skills send here, from any phase, an in-scope finding whose fix needs a choice.'],
  ['the candidate is the choice of the fix', 'The candidate is that choice, never whether to fold or to defer.'],
  ['the choice is stated as a row', 'State it as a row: the options, one recommendation, a level and a basis.'],
  ['the same test triages it', 'Triage it by step 1, with the contract block of this phase: when the block is not in the context, make the call of Preamble 4.'],
  ['the steps are printed when they are not in the context', `The steps named here are those of the decisions skill. When it is not in the context, print it first: \`\`\` ${PRINT_SKILL} \`\`\``],
  ['an adopted gap is ruled then folded', 'Adopted: write its register line as step 5 says, then fold the finding.'],
  ['a case that fires asks', 'A case fires: ask as step 2 says.'],
  ['deferring may be an option', 'One of the options may be to defer the finding.'],
  ['an answer that picks an option is tested, recorded, then folded', 'The answer picks an option: go through steps 4 and 5, then fold the finding.'],
  ['an answer that defers writes no register line', 'The answer defers: skip steps 4 and 5, so write no register line. Defer the finding through `run-ledger.sh defer` with reason needs its own decision: its `DEFERRED(` line answers the question.'],
  ['a fold in review goes to the fixer', 'In `review`, to fold is to hand the pick to the next fixer as its direction.'],
  ['the ledger lines carry the phase in flight', 'The ledger lines carry the phase in flight.'],
  ['the reference is run and pinned first', 'When the choice turns on the reference, run the reference and add the pinned row to the design doc first.'],
];
const LEDGER_SECTIONS = [
  ['step 1', skill, STEP_1, STEP_2, COVERED_RULES],
  ['step 2', skill, STEP_2, STEP_3, ESCALATED_RULES],
  ['Found gap section', foundGap, FOUND_GAP, TO_END, FOUND_GAP_RULES],
];
for (const [section, read, start, end, rules] of LEDGER_SECTIONS) {
  for (const [name, sentence] of rules) {
    test(`Given the decisions skill ${section}, when read, then ${name}`, () => {
      const sut = read();

      const result = sliceProse(sut, start, end);

      assert.ok(result.includes(sentence));
    });
  }
}

test('Given the decisions skill step 2, when read, then the escalation line is appended before the question', () => {
  const sut = skill();

  const result = sliceProse(sut, STEP_2, STEP_3);

  const line = result.indexOf('ESCALATED(<key>):');
  assert.notEqual(line, -1);
  assert.ok(line < result.indexOf('Per escalated candidate:'));
});
