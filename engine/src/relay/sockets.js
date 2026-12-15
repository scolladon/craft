import { chmodSync, existsSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { OWNER_ONLY_FILE } from './home.js';

export const listenAt = (path, onConnection, label) =>
  new Promise((resolve, reject) => {
    const server = createServer(onConnection);
    const fail = (error) => reject(new Error(`${label}: ${error.message}`));
    server.on('error', fail);
    try {
      if (existsSync(path)) rmSync(path);
      server.listen(path, () => {
        chmodSync(path, OWNER_ONLY_FILE);
        resolve(server);
      });
    } catch (error) {
      fail(error);
    }
  });

export const closeServer = (server) => new Promise((resolve) => (server.listening ? server.close(() => resolve()) : resolve()));

export const listenAll = async (listenings) => {
  const settled = await Promise.allSettled(listenings);
  const servers = settled.filter((outcome) => outcome.status === 'fulfilled').map((outcome) => outcome.value);
  const failure = settled.find((outcome) => outcome.status === 'rejected');
  if (!failure) return servers;
  await Promise.all(servers.map(closeServer));
  throw failure.reason;
};
