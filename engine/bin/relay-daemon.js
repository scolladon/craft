#!/usr/bin/env node
import { main } from '../src/relay/daemon-main.js';

const daemon = await main(process.argv.slice(2), { stderr: process.stderr });
process.exitCode = daemon.code;

// Grace timers and canned delays would hold the event loop for minutes; nothing is pending on stdout.
if (daemon.code === 0) {
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, async () => {
      await daemon.close();
      process.exit(0);
    });
  }
}
