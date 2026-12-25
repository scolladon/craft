#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { isEntryPoint } from '../src/cli-io.js';
import { main } from '../src/run-rebuild-main.js';
if (isEntryPoint(import.meta)) {
  process.exitCode = main(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr, readStdin: () => readFileSync(0, 'utf8') });
}
