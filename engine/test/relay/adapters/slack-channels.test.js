import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createChannels, createOnce, slackFailure } from '../../../src/relay/adapters/slack-channels.js';

const CONFIG = { allowList: ['U-1', 'U-2'] };

const FRESH = { 'conversations.create': () => ({ channel: { id: 'C-NEW' } }) };
const TAKEN = {
  'conversations.create': () => {
    throw slackFailure('conversations.create', 'name_taken');
  },
};
const listing = (...channels) => ({ ...TAKEN, 'conversations.list': () => ({ channels }) });

const RUNAWAY_CALLS = 50;

const build = (answers, config = CONFIG) => {
  const calls = [];
  const call = async (method, fields) => {
    if (calls.length >= RUNAWAY_CALLS) throw new Error('the Slack calls never end');
    calls.push({ method, fields });
    return answers[method]?.(fields) ?? {};
  };
  return { calls, sut: createChannels({ config, call }) };
};

const namesOf = (calls) => calls.map(({ method }) => method);
const invited = (calls) => calls.filter(({ method }) => method === 'conversations.invite').map(({ fields }) => fields);

describe('slack channels', () => {
  it('Given a project mapped in the config, When its channel is asked, Then Slack is not called', async () => {
    // Arrange
    const { calls, sut } = build({}, { ...CONFIG, projects: { craft: 'C1' } });

    // Act
    const result = await sut.of('craft');

    // Assert
    assert.equal(result, 'C1');
    assert.deepEqual(calls, []);
  });

  it('Given an unmapped project, When its channel is asked, Then a public channel of that name is created and each allowed person invited once', async () => {
    // Arrange
    const { calls, sut } = build(FRESH, { allowList: ['U-2', 'U-1'], projects: { craft: 'C1' } });

    // Act
    const result = await sut.of('other');

    // Assert
    assert.equal(result, 'C-NEW');
    assert.deepEqual(calls[0], { method: 'conversations.create', fields: { name: 'other', is_private: 'false' } });
    assert.deepEqual(invited(calls), [{ channel: 'C-NEW', users: 'U-2' }, { channel: 'C-NEW', users: 'U-1' }]);
  });

  it('Given a person listed twice on the allow-list, When a channel is created, Then they are invited once', async () => {
    // Arrange
    const { calls, sut } = build(FRESH, { allowList: ['U-1', 'U-2', 'U-1'] });

    // Act
    await sut.of('other');

    // Assert
    assert.deepEqual(invited(calls).map(({ users }) => users), ['U-1', 'U-2']);
  });

  it('Given two concurrent asks on one project, When resolved, Then one channel is created', async () => {
    // Arrange
    const { calls, sut } = build(FRESH);

    // Act
    const result = await Promise.all([sut.of('other'), sut.of('other')]);

    // Assert
    assert.deepEqual(result, ['C-NEW', 'C-NEW']);
    assert.equal(namesOf(calls).filter((method) => method === 'conversations.create').length, 1);
  });

  it('Given two projects, When resolved, Then each gets its own channel', async () => {
    // Arrange
    const { sut } = build({ 'conversations.create': ({ name }) => ({ channel: { id: `C-${name}` } }) });

    // Act
    const result = [await sut.of('one'), await sut.of('two')];

    // Assert
    assert.deepEqual(result, ['C-one', 'C-two']);
  });

  it('Given a name already taken by a channel the bot is in, When resolved, Then that channel is reused and people are invited again', async () => {
    // Arrange
    const { calls, sut } = build(listing({ id: 'C-X', name: 'otherwise', is_member: true }, { id: 'C-OLD', name: 'other', is_member: true }));

    // Act
    const result = await sut.of('other');

    // Assert
    assert.equal(result, 'C-OLD');
    assert.equal(invited(calls).length, 2);
  });

  it('Given the taken channel on the second listing page, When resolved, Then the cursor is followed', async () => {
    // Arrange
    const pages = {
      first: { channels: [], response_metadata: { next_cursor: 'second' } },
      second: { channels: [{ id: 'C-OLD', name: 'other', is_member: true }], response_metadata: { next_cursor: '' } },
    };
    const { sut } = build({ ...TAKEN, 'conversations.list': ({ cursor }) => pages[cursor ?? 'first'] });

    // Act
    const result = await sut.of('other');

    // Assert
    assert.equal(result, 'C-OLD');
  });

  it('Given a taken name, When the channels are listed, Then public channels are requested in pages of 200 and the cursor is sent only from the second page', async () => {
    // Arrange
    const pages = {
      first: { channels: [], response_metadata: { next_cursor: 'second' } },
      second: { channels: [{ id: 'C-OLD', name: 'other', is_member: true }] },
    };
    let pagesServed = 0;
    const listPage = ({ cursor }) => {
      if (++pagesServed > Object.keys(pages).length) throw new Error('the listing never ends');
      return pages[cursor ?? 'first'];
    };
    const { calls, sut } = build({ ...TAKEN, 'conversations.list': listPage });

    // Act
    await sut.of('other');

    // Assert
    const listings = calls.filter(({ method }) => method === 'conversations.list').map(({ fields }) => fields);
    assert.deepEqual(listings, [
      { types: 'public_channel', limit: '200' },
      { types: 'public_channel', limit: '200', cursor: 'second' },
    ]);
  });

  for (const [title, channels, reason] of [
    ['a channel the bot is not in', [{ id: 'C-OLD', name: 'other', is_member: false }], /the bot is not in #other/],
    ['an archived channel', [{ id: 'C-OLD', name: 'other', is_member: true, is_archived: true }], /#other is archived/],
    ['a channel the bot cannot see', [], /#other is taken by a channel the bot cannot see/],
  ]) {
    it(`Given a name taken by ${title}, When resolved, Then it refuses and invites nobody`, async () => {
      // Arrange
      const { calls, sut } = build(listing(...channels));

      // Act
      const result = await sut.of('other').catch((error) => error.message);

      // Assert
      assert.match(result, reason);
      assert.deepEqual(invited(calls), []);
    });
  }

  it('Given a person already in the channel, When invited, Then the next person is still invited', async () => {
    // Arrange
    const { calls, sut } = build({
      ...FRESH,
      'conversations.invite': ({ users }) => {
        if (users === 'U-1') throw slackFailure('conversations.invite', 'already_in_channel');
      },
    });

    // Act
    const result = await sut.of('other');

    // Assert
    assert.equal(result, 'C-NEW');
    assert.equal(invited(calls).length, 2);
  });

  it('Given an invitation that fails, When resolved, Then it refuses rather than post where nobody looks', async () => {
    // Arrange
    const { sut } = build({
      ...FRESH,
      'conversations.invite': () => {
        throw slackFailure('conversations.invite', 'user_not_found');
      },
    });

    // Act
    const result = sut.of('other');

    // Assert
    await assert.rejects(result, /conversations.invite failed: user_not_found/);
  });

  it('Given a creation that fails once, When asked again, Then it is retried', async () => {
    // Arrange
    let failures = 1;
    const { sut } = build({
      'conversations.create': () => {
        if (failures-- > 0) throw slackFailure('conversations.create', 'missing_scope');
        return { channel: { id: 'C-NEW' } };
      },
    });
    await assert.rejects(sut.of('other'), /missing_scope/);

    // Act
    const result = await sut.of('other');

    // Assert
    assert.equal(result, 'C-NEW');
  });

  for (const project of ['Other', 'my.app', '-app', 'a'.repeat(81)]) {
    it(`Given the unmapped project ${project.slice(0, 12)}, When checked, Then it is refused as a channel name`, () => {
      // Arrange
      const { sut } = build({});

      // Act
      const result = () => sut.assertNameable(project);

      // Assert
      assert.throws(result, /cannot name a Slack channel/);
    });
  }

  it('Given a nameable project or a mapped one, When checked, Then both pass', () => {
    // Arrange
    const { sut } = build({}, { ...CONFIG, projects: { 'My.App': 'C1' } });

    // Act
    const result = () => ['my_app-2', 'a'.repeat(80), 'My.App'].forEach(sut.assertNameable);

    // Assert
    assert.doesNotThrow(result);
  });

  it('Given a project named like an object property, When resolved, Then it still gets a channel', async () => {
    // Arrange
    const { sut } = build(FRESH, { ...CONFIG, projects: {} });

    // Act
    const result = await sut.of('constructor');

    // Assert
    assert.equal(result, 'C-NEW');
  });
});

describe('createOnce', () => {
  it('Given a settled attempt for a key, When the key is forgotten, Then the next run makes a new attempt', async () => {
    // Arrange
    const sut = createOnce();
    let made = 0;
    const make = async () => ++made;
    await sut.run('k', make);

    // Act
    sut.forget('k');
    await sut.run('k', make);

    // Assert
    assert.equal(made, 2);
  });

  it('Given an attempt forgotten while it runs, When it fails later, Then the attempt that replaced it stays shared', async () => {
    // Arrange
    const sut = createOnce();
    let failFirst;
    const first = sut.run('k', () => new Promise((_resolve, reject) => { failFirst = reject; }));
    sut.forget('k');
    const second = sut.run('k', async () => 'second');

    // Act
    failFirst(new Error('late'));
    await assert.rejects(first);
    const result = await sut.run('k', async () => 'third');

    // Assert
    assert.equal(result, 'second');
    assert.equal(await second, 'second');
  });
});
