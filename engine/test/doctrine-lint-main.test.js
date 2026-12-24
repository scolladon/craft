import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDoctrine } from '../src/doctrine.js';
import { main } from '../src/doctrine-lint-main.js';
import { makeCaptureIo } from '../test-helpers/capture-io.js';

const EXIT_OK = 0;
const EXIT_INVALID = 2;
const DOCTRINE = 'doctrine.md';
const REGISTER = 'register.md';
const USAGE = 'usage: doctrine-lint <doctrine-file> <register-file>\n';

const entry = (id, overrides = {}) => {
  const bullets = {
    Trigger: 'a trigger',
    Rule: 'a rule',
    Evidence: 'R-546 — why',
    'Counter-cases': 'none',
    ...overrides,
  };
  const lines = Object.entries(bullets).map(([k, v]) => `- **${k}:** ${v}`);
  return [`## D-${id} — Title ${id}`, ...lines].join('\n');
};

const line = (id, tail = '') => `- R-${id} [] A statement.${tail}`;
const register = (...lines) => `# Rulings\n\n${lines.join('\n')}\n`;

const WORK = '/work';
const sut = main;

function run(argv, { doctrine = '', registerText = register(line(546)), isFile = true, registerIsFile = true } = {}) {
  const io = makeCaptureIo();
  const deps = {
    cwd: () => WORK,
    isFile: (p) => (p === `${WORK}/${DOCTRINE}` && isFile) || (p === `${WORK}/${REGISTER}` && registerIsFile),
    readFile: (p) => {
      if (p === `${WORK}/${DOCTRINE}`) return doctrine;
      if (p === `${WORK}/${REGISTER}`) return registerText;
      throw new Error(`unexpected read ${p}`);
    },
  };
  const code = sut(argv, io, deps);
  return { code, out: io.stdout.joined(), err: io.stderr.joined() };
}

describe('doctrine-lint main', () => {
  it('Given no arguments, when main runs, then it writes the usage line to stderr and returns 2', () => {
    const argv = [];

    const result = run(argv);

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.err, USAGE);
  });

  it('Given three arguments, when main runs, then it writes the usage line to stderr and returns 2', () => {
    const argv = [DOCTRINE, REGISTER, 'extra'];

    const result = run(argv);

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.err, USAGE);
  });

  it('Given an absent doctrine file, when main runs, then it reports no such file and returns 2', () => {
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { isFile: false });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: no such file ${DOCTRINE}\n`);
  });

  it('Given a register that is not a file, when main runs, then it reports no such file and returns 2', () => {
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { registerIsFile: false });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: no such file ${REGISTER}\n`);
  });

  it('Given a doctrine citing a ruling the register holds, when main runs, then it prints the OK line naming ruling citations and returns 0', () => {
    const doctrine = `${entry(1, { Evidence: 'R-901 — why' })}\n`;
    const registerText = register(line(901));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
    assert.equal(result.out, 'doctrine-lint: 1 entries, 1 ruling citations — OK\n');
  });

  it('Given evidence and counter-case citations, when main runs, then both are counted', () => {
    const doctrine = `${entry(1, { 'Counter-cases': 'R-902 — why' })}\n`;
    const registerText = register(line(546), line(902));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.out, 'doctrine-lint: 1 entries, 2 ruling citations — OK\n');
  });

  it('Given a doctrine with a malformed heading, when main runs, then it prints the parser error with file and line and returns 2', () => {
    const doctrine = '# Doctrine\n\n## nonsense\n';
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:3: heading must be "## D-<n> — <title>"\n`);
  });

  it('Given an evidence id with no register line, when main runs, then it reports it does not resolve and returns 2', () => {
    const doctrine = `${entry(1, { Evidence: 'R-901 — why' })}\n`;
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: R-901 does not resolve\n`);
  });

  it('Given a cited id on two register lines, the first superseded, when main runs, then it reports the duplicate and that the id is ambiguous', () => {
    const doctrine = `${entry(1, { Evidence: 'R-901 — why' })}\n`;
    const registerText = register(line(901, ' Superseded by R-902: the whole ruling.'), line(901), line(902));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${REGISTER}:4: duplicate id R-901\ndoctrine-lint: ${DOCTRINE}:1: D-1: R-901 is ambiguous\n`);
  });

  it('Given a cited ruling that is superseded, when main runs, then it reports it is superseded', () => {
    const doctrine = `${entry(1, { Evidence: 'R-901 — why' })}\n`;
    const registerText = register(line(901, ' Superseded by R-902: the whole ruling.'), line(902));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: R-901 is superseded\n`);
  });

  it('Given a counter-case ruling that is superseded, when main runs, then it reports it is superseded', () => {
    const doctrine = `${entry(1, { Evidence: 'R-902 — why', 'Counter-cases': 'R-901 — exception' })}\n`;
    const registerText = register(line(901, ' Superseded by R-902: the whole ruling.'), line(902));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: R-901 is superseded\n`);
  });

  it('Given a cited ruling that is rejected, when main runs, then it resolves', () => {
    const doctrine = `${entry(1, { Evidence: 'R-901 — why' })}\n`;
    const registerText = register(line(901, ' Rejected: reverted after measurement.'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
  });

  it('Given an adoption basis naming DOCTRINE(D-9) and no D-9 entry, when main runs, then it reports the orphan at the register line', () => {
    const doctrine = `${entry(1)}\n`;
    const registerText = register(line(546), line(547, ' Adopted: DOCTRINE(D-9).'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${REGISTER}:4: DOCTRINE(D-9) names no entry\n`);
  });

  it('Given an adoption basis naming an existing entry, when main runs, then it reports nothing', () => {
    const doctrine = `${entry(1)}\n`;
    const registerText = register(line(546), line(547, ' Adopted: DOCTRINE(D-1).'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
  });

  it('Given a basis holding only the placeholder DOCTRINE(D-n), when main runs, then it reports nothing', () => {
    const doctrine = `${entry(1)}\n`;
    const registerText = register(line(546), line(547, ' Adopted: DOCTRINE(D-n) and DOCTRINE(D-<n>).'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
  });

  it('Given an entry resting on one line adopted on a principle, when main runs, then it reports that no owner ruling stands behind it', () => {
    const doctrine = `${entry(1)}\n`;
    const registerText = register(line(546, ' Adopted: PRINCIPLE(YAGNI).'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: needs an owner ruling marked (tested), or two independent rulings, one of them from the owner\n`);
  });

  it('Given a withdrawn entry resting on one adopted line, when main runs, then it returns 0', () => {
    const doctrine = `${entry(1, { Rule: 'withdrawn — too broad' })}\n`;
    const registerText = register(line(546, ' Adopted: PRINCIPLE(YAGNI).'));
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
  });

  it('Given a withdrawn entry citing a missing ruling, when main runs, then it reports it does not resolve and returns 2', () => {
    const doctrine = `${entry(1, { Rule: 'withdrawn — too broad', Evidence: 'R-901 — why' })}\n`;
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: R-901 does not resolve\n`);
  });

  it('Given a register with a malformed line, when main runs, then the parse error is a finding at that line', () => {
    const doctrine = `${entry(1)}\n`;
    const registerText = register(line(546), '- nonsense');
    const argv = [DOCTRINE, REGISTER];

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${REGISTER}:4: not a ruling line\n`);
  });

  it('Given a doctrine path holding a control character, when it is absent, then the message escapes it', () => {
    const io = makeCaptureIo();
    const argv = ['a\u001bb.md', REGISTER];

    const code = sut(argv, io, { cwd: () => WORK, isFile: () => false });

    assert.equal(code, EXIT_INVALID);
    assert.equal(io.stdout.joined(), 'doctrine-lint: no such file a\\x1bb.md\n');
  });

  it('Given a doctrine path holding a control character, when a finding is reported, then the label escapes it', () => {
    const io = makeCaptureIo();
    const argv = ['a\u001bb.md', REGISTER];
    const deps = { cwd: () => WORK, isFile: () => true, readFile: (p) => (p.endsWith(REGISTER) ? register(line(546)) : '## D-1 — Title\n') };

    const code = sut(argv, io, deps);

    assert.equal(code, EXIT_INVALID);
    assert.ok(io.stdout.joined().startsWith('doctrine-lint: a\\x1bb.md:'));
    assert.ok(!io.stdout.joined().includes('\u001b'));
  });

  it('Given a register path holding a control character, when its parse and orphan findings are reported, then every label escapes it', () => {
    const io = makeCaptureIo();
    const argv = [DOCTRINE, 'a\u001bb.md'];
    const registerText = register(line(546), '- nonsense', line(547, ' Adopted: DOCTRINE(D-9).'));
    const deps = { cwd: () => WORK, isFile: () => true, readFile: (p) => (p.endsWith(DOCTRINE) ? `${entry(1)}\n` : registerText) };

    const code = sut(argv, io, deps);

    const labelled = io.stdout.joined().split('\n').filter((l) => l.startsWith('doctrine-lint: a\\x1bb.md:'));
    assert.equal(code, EXIT_INVALID);
    assert.equal(labelled.length, 2);
    assert.ok(!io.stdout.joined().includes('\u001b'));
  });

  it('Given a ruling path holding a C1 control and a bidi override, when its finding is reported, then the message escapes both', () => {
    const io = makeCaptureIo();
    const argv = [DOCTRINE, REGISTER];
    const registerText = register(line(546), '- R-547 [../a\u009bb\u202e.js] A statement.');
    const deps = { cwd: () => WORK, isFile: () => true, readFile: (p) => (p.endsWith(DOCTRINE) ? `${entry(1)}\n` : registerText) };

    const code = sut(argv, io, deps);

    assert.equal(code, EXIT_INVALID);
    assert.equal(io.stdout.joined(), `doctrine-lint: ${REGISTER}:4: path "../a\\x9bb\\u{202e}.js" must be repo-relative, canonical, without whitespace, "..", "~", "," or brackets\n`);
  });

  it('Given a doctrine path holding a control character, when a citation does not resolve, then the citation label escapes it', () => {
    const io = makeCaptureIo();
    const argv = ['a\u001bb.md', REGISTER];
    const deps = { cwd: () => WORK, isFile: () => true, readFile: (p) => (p.endsWith(REGISTER) ? register(line(546)) : `${entry(1, { Evidence: 'R-999' })}\n`) };

    const code = sut(argv, io, deps);

    assert.equal(code, EXIT_INVALID);
    assert.match(io.stdout.joined(), /^doctrine-lint: a\\x1bb\.md:\d+: .*R-999 does not resolve/m);
    assert.ok(!io.stdout.joined().includes('\u001b'));
  });
});

const AGAINST = 'Ruled: against the recommendation.';
const WITH = 'Ruled: with the recommendation.';
const keyed = (id, pick, tail) => line(id, ` Trade-off: unread-output -> ${pick}. ${tail}`);
const okLine = (citations) => `doctrine-lint: 1 entries, ${citations} ruling citations — OK\n`;

describe('doctrine-lint main, notes', () => {
  const argv = [DOCTRINE, REGISTER];
  const doctrineOn = (overrides) => `${entry(1, overrides)}\n`;
  const dueLines = [keyed(901, 'cut', WITH), keyed(911, 'cut', 'Adopted: PRINCIPLE(YAGNI).')];

  it('Given a due promotion, when main runs, then it prints the note before the OK line and returns 0', () => {
    const registerText = register(line(546), ...dueLines);

    const result = run(argv, { doctrine: doctrineOn(), registerText });

    assert.equal(result.code, EXIT_OK);
    assert.equal(result.out, `doctrine-lint: DUE(unread-output): cut from R-901, R-911\n${okLine(1)}`);
  });

  it('Given an entry on one ruling marked tested, when main runs, then it prints the OK line and returns 0', () => {
    const registerText = register(keyed(901, 'cut', WITH));

    const result = run(argv, { doctrine: doctrineOn({ Evidence: 'R-901 (tested)' }), registerText });

    assert.equal(result.code, EXIT_OK);
    assert.equal(result.out, okLine(1));
  });

  it('Given an entry on one ruling not marked tested, when main runs, then it reports that no owner ruling stands behind it', () => {
    const registerText = register(keyed(901, 'cut', WITH));

    const result = run(argv, { doctrine: doctrineOn({ Evidence: 'R-901' }), registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: needs an owner ruling marked (tested), or two independent rulings, one of them from the owner\n`);
  });

  const withdrawnCiting = [
    ['as Evidence', { Evidence: 'R-901 — why' }, 1],
    ['as a counter-case', { Evidence: 'R-902', 'Counter-cases': 'R-901 — exception' }, 2],
  ];
  for (const [name, bullets, citations] of withdrawnCiting) {
    it(`Given a withdrawn entry citing a superseded ruling ${name}, when main runs, then it prints the OK line and returns 0`, () => {
      const registerText = register(line(901, ' Superseded by R-902: the whole ruling.'), line(902));
      const doctrine = doctrineOn({ Rule: 'withdrawn — reversed', ...bullets });

      const result = run(argv, { doctrine, registerText });

      assert.equal(result.code, EXIT_OK);
      assert.equal(result.out, okLine(citations));
    });
  }

  it('Given a withdrawn entry citing a reversed ruling and two agreeing rulings since, when main runs, then the promotion of the new pick is due', () => {
    const reversed = keyed(901, 'cut', `${WITH} Superseded by R-902: the whole ruling.`);
    const registerText = register(reversed, keyed(902, 'keep', WITH), keyed(903, 'keep', WITH));
    const doctrine = doctrineOn({ Rule: 'withdrawn — reversed', Evidence: 'R-901' });

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.code, EXIT_OK);
    assert.equal(result.out, `doctrine-lint: DUE(unread-output): keep from R-902, R-903\n${okLine(1)}`);
  });

  const counterCases = [
    ['a live line with another pick', keyed(923, 'keep', WITH), 'R-923 opposes'],
    ['a vetoed line with the pick of its evidence', keyed(930, 'cut', 'Adopted: PRINCIPLE(YAGNI). Rejected: no.'), 'R-930 vetoed'],
  ];
  for (const [name, other, note] of counterCases) {
    it(`Given an entry lacking ${name} as a counter-case, when main runs, then it prints the note and returns 0`, () => {
      const registerText = register(keyed(901, 'cut', AGAINST), other);

      const result = run(argv, { doctrine: doctrineOn({ Evidence: 'R-901 — why' }), registerText });

      assert.equal(result.code, EXIT_OK);
      assert.equal(result.out, `doctrine-lint: COUNTER(D-1): ${note}\n${okLine(1)}`);
    });
  }

  it('Given a due promotion and a missing counter-case, when main runs, then the promotion is printed first', () => {
    const overruled = line(905, ' Trade-off: other-key -> go. Ruled: against the recommendation.');
    const agreeing = line(906, ' Trade-off: other-key -> go. Adopted: PRINCIPLE(YAGNI).');
    const registerText = register(keyed(901, 'cut', AGAINST), overruled, agreeing, keyed(923, 'keep', WITH));

    const result = run(argv, { doctrine: doctrineOn({ Evidence: 'R-901 — why' }), registerText });

    assert.equal(result.out, `doctrine-lint: DUE(other-key): go from R-905, R-906\ndoctrine-lint: COUNTER(D-1): R-923 opposes\n${okLine(1)}`);
  });

  it('Given a register its own lint refuses, when main runs, then the register finding is printed, no note, and it returns 2', () => {
    const forged = [keyed(901, 'cut', `${AGAINST} Superseded by R-903: all.`), keyed(902, 'keep', `${WITH} Superseded by R-903: all.`), keyed(903, 'cut', 'Adopted: PRINCIPLE(YAGNI).')];
    const registerText = register(line(546), ...forged);

    const result = run(argv, { doctrine: doctrineOn(), registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${REGISTER}:6: an adopted line cannot overturn R-902: a line that changes its key or pick is "Ruled:"\n`);
  });

  it('Given a finding and a due promotion, when main runs, then only the finding is printed and it returns 2', () => {
    const registerText = register(line(546), ...dueLines);

    const result = run(argv, { doctrine: doctrineOn({ Evidence: 'R-999 — why' }), registerText });

    assert.equal(result.code, EXIT_INVALID);
    assert.equal(result.out, `doctrine-lint: ${DOCTRINE}:1: D-1: R-999 does not resolve\n`);
  });

  it('Given an entry that lists the counter-case, when main runs, then it prints the OK line only', () => {
    const registerText = register(keyed(901, 'cut', AGAINST), keyed(923, 'keep', WITH));
    const doctrine = doctrineOn({ Evidence: 'R-901 — why', 'Counter-cases': 'R-923 — exception' });

    const result = run(argv, { doctrine, registerText });

    assert.equal(result.out, okLine(2));
  });
});

const OWNER_RULE_WITHDRAWAL = 'withdrawn — an owner rule, not a rule of this repository; its home is the owner\'s user doctrine';
const OWNER_RULES = [
  'A proven defect the change exposes is fixed in the change, not filed',
  'Code that cannot change behaviour is deleted',
  'One verdict, one implementation, shared by every caller',
  'Decide by measurement or probe, not assumption',
];

describe('doctrine-lint main, the committed files', () => {
  const committed = (name) => fileURLToPath(new URL(`../../docs/contributing/${name}`, import.meta.url));

  it('Given the committed doctrine and register, when main runs, then it returns 0 and ends on the OK line, pending notes or not', () => {
    const io = makeCaptureIo();

    const code = sut([committed('DOCTRINE.md'), committed('RULINGS.md')], io);

    assert.equal(code, EXIT_OK);
    assert.match(io.stdout.joined(), /(^|\n)doctrine-lint: \d+ entries, \d+ ruling citations — OK\n$/);
  });

  it('Given the committed doctrine, when the entries holding the owner-rule withdrawal are read, then they are the four owner rules and each is withdrawn', () => {
    const content = readFileSync(committed('DOCTRINE.md'), 'utf8');

    const result = parseDoctrine(content).entries.filter(({ rule }) => rule === OWNER_RULE_WITHDRAWAL);

    assert.deepEqual(result.map(({ title, withdrawn }) => ({ title, withdrawn })), OWNER_RULES.map((title) => ({ title, withdrawn: true })));
  });
});
