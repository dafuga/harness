#!/usr/bin/env bun
import { runBudgetCli } from '../workflows/execution-runtimes/runBudgetCli';

process.exitCode = await runBudgetCli(process.argv.slice(2));
