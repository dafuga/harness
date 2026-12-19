#!/usr/bin/env bun
import { runGateCli } from '../workflows/execution-runtimes/runGateCli';

await runGateCli(process.argv.slice(2));
