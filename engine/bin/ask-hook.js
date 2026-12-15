#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { runAskHook } from '../src/ask-hook-main.js';

const run = (command, args, options) => {
  const { status, signal, stdout, error } = spawnSync(command, args, { encoding: 'utf8', ...options });
  return { status, signal, stdout, error };
};

await runAskHook({ stdin: readFileSync(0, 'utf8'), env: process.env, stdout: process.stdout, stderr: process.stderr, connect, run, home: homedir() });
