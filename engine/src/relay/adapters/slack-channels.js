// One Slack channel per project, created on the project's first ask. Slack is the only record of
// it: after a daemon restart the channel is found again by its name.

import { CHANNEL_NAME } from '../project.js';

const PAGE_SIZE = '200';

export const slackFailure = (method, reason) => Object.assign(new Error(`slack ${method} failed: ${reason}`), { reason });

// Concurrent callers share one attempt; a failed attempt is forgotten so the next caller retries.
export const createOnce = () => {
  const attempts = new Map();
  return {
    run: (key, make) => {
      if (attempts.has(key)) return attempts.get(key);
      const attempt = make();
      attempts.set(key, attempt);
      // A forgotten attempt that fails late must leave the one that replaced it alone.
      attempt.catch(() => {
        if (attempts.get(key) === attempt) attempts.delete(key);
      });
      return attempt;
    },
    forget: (key) => attempts.delete(key),
  };
};

const unless = (reason, recover) => (error) => {
  if (error.reason !== reason) throw error;
  return recover();
};

export const createChannels = ({ config, call }) => {
  const channels = createOnce();
  const people = [...new Set(config.allowList)];

  const mappedOf = (project) => (Object.hasOwn(config.projects ?? {}, project) ? config.projects[project] : undefined);

  const findByName = async (name, cursor) => {
    const page = await call('conversations.list', { types: 'public_channel', limit: PAGE_SIZE, ...(cursor && { cursor }) });
    const found = page.channels.find((channel) => channel.name === name);
    const next = page.response_metadata?.next_cursor;
    return found || !next ? found : findByName(name, next);
  };

  // A channel the bot was never invited to belongs to someone else: asks must not be posted there.
  const adopt = async (name) => {
    const channel = await findByName(name);
    if (!channel) throw new Error(`slack #${name} is taken by a channel the bot cannot see`);
    if (channel.is_archived) throw new Error(`slack #${name} is archived`);
    if (!channel.is_member) throw new Error(`slack: the bot is not in #${name}`);
    return channel.id;
  };

  const create = async (name) => (await call('conversations.create', { name, is_private: 'false' })).channel.id;

  const invite = (channel, user) =>
    call('conversations.invite', { channel, users: user }).catch(unless('already_in_channel', () => undefined));

  const provide = async (name) => {
    const channel = await create(name).catch(unless('name_taken', () => adopt(name)));
    for (const user of people) await invite(channel, user);
    return channel;
  };

  return {
    of: async (project) => mappedOf(project) ?? channels.run(project, () => provide(project)),
    assertNameable: (project) => {
      if (!mappedOf(project) && !CHANNEL_NAME.test(project)) throw new Error(`project ${project} cannot name a Slack channel`);
    },
  };
};
