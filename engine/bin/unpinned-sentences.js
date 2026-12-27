#!/usr/bin/env node
import { isEntryPoint } from '../src/cli-io.js';
import { main } from '../src/unpinned-sentences-main.js';
if (isEntryPoint(import.meta)) {
  // A write that nobody reads would keep the process alive after a stop.
  process.exit(await main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr }));
}
