import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALREADY_ANSWERED_PREFIX,
  AUTHORITY,
  EXPIRED_NOTICE,
  REPLY_GRAMMAR,
  UNROUTABLE_NOTICE,
  authorise,
  expire,
  isSettled,
  openAsk,
  parseReply,
  settle,
} from '../../src/relay/core.js';

const authority = { allowList: ['u1', '7'], botId: 'bot' };

describe('authorise', () => {
  it('Given an ask, When an unlisted author answers, Then it is ignored', () => {
    // Arrange
    const sut = authorise;

    // Act
    const result = sut('stranger', authority);

    // Assert
    assert.equal(result, AUTHORITY.IGNORED);
  });

  it('Given an ask, When a listed author answers, Then it is allowed', () => {
    // Arrange
    const sut = authorise;

    // Act
    const result = sut('u1', authority);

    // Assert
    assert.equal(result, AUTHORITY.ALLOWED);
  });

  it('Given an integer author id, When compared to a string allow list, Then it is allowed', () => {
    // Arrange
    const sut = authorise;

    // Act
    const result = sut(7, authority);

    // Assert
    assert.equal(result, AUTHORITY.ALLOWED);
  });

  it('Given no bot id, When an author named like the missing value answers, Then it is ignored', () => {
    // Arrange
    const sut = authorise;

    // Act
    const result = sut('undefined', { allowList: [] });

    // Assert
    assert.equal(result, AUTHORITY.IGNORED);
  });

  it("Given the bot's own id, When authorised, Then it is own", () => {
    // Arrange
    const sut = authorise;

    // Act
    const result = sut('bot', { ...authority, allowList: ['bot'] });

    // Assert
    assert.equal(result, AUTHORITY.OWN);
  });
});

const candidate = (questionIndex, authorName, value = 'x') => ({
  questionIndex,
  value,
  authorId: authorName,
  authorName,
  at: 1,
});

describe('settle', () => {
  it('Given an open ask, When a first candidate arrives, Then it wins', () => {
    // Arrange
    const sut = settle;
    const ask = openAsk(1);

    // Act
    const result = sut(ask, candidate(0, 'ann'));

    // Assert
    assert.equal(result.winner.authorName, 'ann');
    assert.equal(result.state.winners[0].authorName, 'ann');
    assert.equal(ask.winners[0], null);
  });

  it('Given a won question, When a second candidate arrives, Then it gets the already-answered notice', () => {
    // Arrange
    const sut = settle;
    const first = settle(openAsk(1), candidate(0, 'ann')).state;

    // Act
    const result = sut(first, candidate(0, 'bob'));

    // Assert
    assert.equal(result.notice, `${ALREADY_ANSWERED_PREFIX}ann`);
    assert.equal(result.winner, undefined);
    assert.equal(result.state.winners[0].authorName, 'ann');
  });

  it('Given a two-question ask, When both are won, Then it is settled only after the second', () => {
    // Arrange
    const one = settle(openAsk(2), candidate(0, 'ann')).state;
    const both = settle(one, candidate(1, 'bob')).state;
    const sut = isSettled;

    // Act
    const result = [one, both].map((state) => sut(state));

    // Assert
    assert.deepEqual(result, [false, true]);
  });

  it('Given an expired ask, When a candidate arrives, Then it gets the expired notice and no winner', () => {
    // Arrange
    const sut = settle;
    const ask = expire(openAsk(1));

    // Act
    const result = sut(ask, candidate(0, 'ann'));

    // Assert
    assert.equal(result.notice, EXPIRED_NOTICE);
    assert.equal(result.winner, undefined);
    assert.equal(result.state.winners[0], null);
  });

  it('Given the expired notice, When read, Then it uses the exact em dash', () => {
    // Arrange
    const sut = EXPIRED_NOTICE;

    // Act
    const result = sut;

    // Assert
    assert.equal(result, 'expired — answer in the session');
  });
});

describe('core constants', () => {
  it('Given the authority values, When read, Then they are the exact words', () => {
    // Arrange
    const sut = AUTHORITY;

    // Act
    const result = { ...sut };

    // Assert
    assert.deepEqual(result, { ALLOWED: 'allowed', IGNORED: 'ignored', OWN: 'own' });
  });

  it('Given the unroutable notice, When read, Then it is the exact sentence', () => {
    // Arrange
    const sut = UNROUTABLE_NOTICE;

    // Act
    const result = sut;

    // Assert
    assert.equal(result, 'Reply not taken: use the buttons, or answer when only one ask is open here.');
  });
});

const ten = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const tenMulti = [{ question: 'Q?', options: ten, multiSelect: true }];
const tenQuestions = Array.from({ length: 10 }, (_, i) => ({ question: `Q${i}?`, options: ['A', 'B'], multiSelect: false }));
const answersOf = (value) => ({ kind: 'answers', answers: [{ questionIndex: 0, value }] });

describe('parseReply boundaries', () => {
  for (const text of ['0x1', '1.0', 'x1', '1x']) {
    it(`Given the non-index text ${text}, When parsed on a single-select, Then it stays free text`, () => {
      // Arrange
      const sut = parseReply;

      // Act
      const result = sut(text, one);

      // Assert
      assert.deepEqual(result, answersOf(text));
    });
  }

  it('Given a two-digit index, When parsed, Then it maps to the tenth label', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('10', [{ question: 'Q?', options: ten, multiSelect: false }]);

    // Assert
    assert.deepEqual(result, answersOf('J'));
  });

  for (const [text, labels] of [
    ['1,2', ['A', 'B']],
    ['1 ,2', ['A', 'B']],
    ['1, 2', ['A', 'B']],
    ['1,2,3', ['A', 'B', 'C']],
    ['10,1', ['J', 'A']],
    ['1,10', ['A', 'J']],
  ]) {
    it(`Given the list ${text}, When parsed on a multi-select, Then it maps to the labels`, () => {
      // Arrange
      const sut = parseReply;

      // Act
      const result = sut(text, tenMulti);

      // Assert
      assert.deepEqual(result, answersOf(labels));
    });
  }

  for (const text of ['0x1,2', '1,0x2', '1,2x', 'x1,2']) {
    it(`Given the malformed list ${text}, When parsed on a multi-select, Then it stays free text`, () => {
      // Arrange
      const sut = parseReply;

      // Act
      const result = sut(text, tenMulti);

      // Assert
      assert.deepEqual(result, answersOf(text));
    });
  }

  it('Given an index list, When parsed on a single-select, Then it stays free text', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('1,2', one);

    // Assert
    assert.deepEqual(result, answersOf('1,2'));
  });

  it('Given a label name on a multi-select, When parsed, Then it maps to the wrapped label', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('b', oneMulti);

    // Assert
    assert.deepEqual(result, answersOf(['B']));
  });

  for (const [title, text, questionIndex] of [
    ['an indented line', '  Q1: A', 0],
    ['a space before the colon', 'Q1 : A', 0],
    ['no space after the colon', 'Q1:A', 0],
    ['a two-digit question number', 'Q10: B', 9],
  ]) {
    it(`Given ${title}, When parsed, Then the answer lands on its question`, () => {
      // Arrange
      const sut = parseReply;

      // Act
      const result = sut(text, tenQuestions);

      // Assert
      assert.deepEqual(result, { kind: 'answers', answers: [{ questionIndex, value: text.endsWith('B') ? 'B' : 'A' }] });
    });
  }

  for (const [title, text] of [
    ['a prefix before Q', 'see Q1: A'],
    ['a trailing carriage return', 'Q1: A\r'],
  ]) {
    it(`Given ${title}, When parsed on several questions, Then no line is an answer`, () => {
      // Arrange
      const sut = parseReply;

      // Act
      const result = sut(text, two);

      // Assert
      assert.deepEqual(result, { kind: 'invalid' });
    });
  }

  it('Given a blank answer line and a filled one, When parsed, Then only the filled one answers', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('Q1:\nQ2: Y', two);

    // Assert
    assert.deepEqual(result, { kind: 'answers', answers: [{ questionIndex: 1, value: 'Y' }] });
  });
});

const one = [{ question: 'Q?', options: ['A', 'B', 'C'], multiSelect: false }];
const oneMulti = [{ question: 'Q?', options: ['A', 'B', 'C'], multiSelect: true }];
const two = [
  { question: 'Q1?', options: ['A', 'B'], multiSelect: false },
  { question: 'Q2?', options: ['X', 'Y'], multiSelect: false },
];

describe('parseReply', () => {
  it('Given an option number, When parsed, Then it maps to the label', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('2', one);

    // Assert
    assert.deepEqual(result, { kind: 'answers', answers: [{ questionIndex: 0, value: 'B' }] });
  });

  it('Given a label in other casing, When parsed, Then it maps to the canonical label', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut(' b ', one);

    // Assert
    assert.deepEqual(result, { kind: 'answers', answers: [{ questionIndex: 0, value: 'B' }] });
  });

  it('Given a multiSelect list, When parsed, Then labels keep the given order', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('3, 1', oneMulti);

    // Assert
    assert.deepEqual(result, {
      kind: 'answers',
      answers: [{ questionIndex: 0, value: ['C', 'A'] }],
    });
  });

  it('Given a multiSelect single number, When parsed, Then it is a one-label array', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('1', oneMulti).answers[0].value;

    // Assert
    assert.deepEqual(result, ['A']);
  });

  it('Given a multiSelect label, When parsed, Then it is a one-label array', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('c', oneMulti).answers[0].value;

    // Assert
    assert.deepEqual(result, ['C']);
  });

  it('Given a multiSelect list with an out-of-range index, When parsed, Then it is free text', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('1,9', oneMulti).answers[0].value;

    // Assert
    assert.equal(result, '1,9');
  });

  it('Given an out-of-range number, When parsed, Then it is free text', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('9', one).answers[0].value;

    // Assert
    assert.equal(result, '9');
  });

  it('Given free text, When parsed, Then it is kept', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('hello', one).answers[0].value;

    // Assert
    assert.equal(result, 'hello');
  });

  it('Given whitespace only, When parsed, Then it is invalid', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('   ', one);

    // Assert
    assert.deepEqual(result, { kind: 'invalid' });
  });

  it('Given several questions addressed by line, When parsed, Then each is answered', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('Q1: 2\nq2: other', two);

    // Assert
    assert.deepEqual(result, {
      kind: 'answers',
      answers: [
        { questionIndex: 0, value: 'B' },
        { questionIndex: 1, value: 'other' },
      ],
    });
  });

  it('Given several questions and an unaddressed text, When parsed, Then it is invalid', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('just text', two);

    // Assert
    assert.deepEqual(result, { kind: 'invalid' });
  });

  it('Given two lines for one question, When parsed, Then the first wins', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('Q1: 1\nQ1: 2', two).answers;

    // Assert
    assert.deepEqual(result, [{ questionIndex: 0, value: 'A' }]);
  });

  it('Given an out-of-range question line, When parsed, Then it is invalid', () => {
    // Arrange
    const sut = parseReply;

    // Act
    const result = sut('Q3: 1', two);

    // Assert
    assert.deepEqual(result, { kind: 'invalid' });
  });

  it('Given the reply grammar, When read, Then it is one line', () => {
    // Arrange
    const sut = REPLY_GRAMMAR;

    // Act
    const result = sut.split('\n').length;

    // Assert
    assert.equal(result, 1);
  });
});

const mulberry32 = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ALPHABET = ['1', '2', '3', '9', ',', ' ', '\n', 'Q', 'q', ':', 'A', 'b', 'hello', 'é', '—', '\u{1F600}'];

describe('parseReply properties', () => {
  it('Given 500 generated strings, When parsed, Then it never throws and free text is verbatim', () => {
    // Arrange
    const sut = parseReply;
    const next = mulberry32(42);
    const generate = () =>
      Array.from({ length: Math.floor(next() * 12) }, () => ALPHABET[Math.floor(next() * ALPHABET.length)]).join('');
    const cases = Array.from({ length: 500 }, generate).flatMap((input) => [one, oneMulti, two].map((questions) => ({ input, questions })));
    const isVerbatim = ({ input, questions, reply }) => {
      const value = reply.answers?.[0].value;
      return questions !== one || typeof value !== 'string' || one[0].options.includes(value) || value === input;
    };

    // Act
    const result = cases.map(({ input, questions }) => ({ input, questions, reply: sut(input, questions) }));

    // Assert
    assert.deepEqual(result.filter(({ reply }) => !['answers', 'invalid'].includes(reply.kind)), []);
    assert.deepEqual(result.filter((each) => !isVerbatim(each)), []);
  });
});
