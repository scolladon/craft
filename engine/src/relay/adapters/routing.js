// The asks one chat adapter is listening for. Free text reaches an ask only when it is the sole
// open one on its thread, live or caught up alike; anything else reaches the newest open ask
// flagged unroutable, without its text, so a reply is never credited to an ask its author did not
// mean and the relay decides who may be told so. A settled ask keeps listening for a fixed window,
// so a late answer is told it came too late.

export const LATE_ANSWER_WINDOW_S = 900;
const MS_PER_S = 1000;

const isOpen = (subscriber) => subscriber.settledAt === undefined;

export const createSubscribers = ({ name, now, log }) => {
  const all = new Set();

  const end = (subscriber) => {
    subscriber.ended = true;
    all.delete(subscriber);
    subscriber.wake();
  };

  const prune = () => {
    for (const subscriber of all) {
      if (!isOpen(subscriber) && now() - subscriber.settledAt > LATE_ANSWER_WINDOW_S * MS_PER_S) end(subscriber);
    }
  };

  const listed = () => {
    prune();
    return [...all];
  };

  const open = () => listed().filter(isOpen);

  const offer = (subscriber, candidate) => {
    subscriber.queue.push(candidate);
    subscriber.wake();
  };

  const markSeen = (subscriber, id) => {
    subscriber.seen.add(id);
    subscriber.lastId = Math.max(subscriber.lastId, id);
  };

  const unroutable = ({ authorId, authorName, at }) => ({ unroutable: true, authorId, authorName, at });

  // Catch-up and live delivery overlap, so a message counts once, and only for posts it follows.
  const routeText = (isOnThread, { id, candidate }) => {
    const here = listed().filter((subscriber) => isOnThread(subscriber.postRef));
    const openHere = here.filter(isOpen);
    const hearers = openHere.length > 0 ? openHere : here;
    if (hearers.length === 0) {
      log(`${name} text ignored author=${candidate.authorId} (no ask)`);
      return;
    }
    if (!hearers.some((subscriber) => subscriber.postId < id && !subscriber.seen.has(id))) return;
    for (const subscriber of hearers) markSeen(subscriber, id);
    const newest = hearers.at(-1);
    const isRoutable = openHere.length <= 1;
    offer(newest, isRoutable ? candidate : unroutable(candidate));
  };

  return {
    open,
    routeText,
    add: (postRef, postId, since) => {
      const subscriber = { postRef, postId, since, queue: [], seen: new Set(), lastId: postId, wake: () => {} };
      all.add(subscriber);
      return subscriber;
    },
    remove: (subscriber) => all.delete(subscriber),
    offerTo: (isPost, candidate) => {
      for (const subscriber of listed()) if (isPost(subscriber.postRef)) offer(subscriber, candidate);
    },
    settle: (isPost) => {
      for (const subscriber of open()) if (isPost(subscriber.postRef)) subscriber.settledAt = now();
    },
    wakeAll: () => {
      for (const subscriber of all) subscriber.wake();
    },
  };
};
