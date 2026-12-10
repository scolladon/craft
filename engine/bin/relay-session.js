#!/usr/bin/env node
import { main } from '../src/relay/session-main.js';

process.exitCode = await main(process.argv.slice(2), { env: process.env, stdout: process.stdout, stderr: process.stderr });
