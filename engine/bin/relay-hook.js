#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { runHook } from '../src/relay/hook-main.js';

await runHook({ stdin: readFileSync(0, 'utf8'), env: process.env, stdout: process.stdout, stderr: process.stderr, connect });
