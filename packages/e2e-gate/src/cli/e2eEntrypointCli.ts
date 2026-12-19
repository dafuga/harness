#!/usr/bin/env bun
import { runEntrypointCli } from '../workflows/execution-runtimes/runEntrypointCli';

process.exitCode = await runEntrypointCli(process.env);
