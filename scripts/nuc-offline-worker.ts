#!/usr/bin/env bun
// @harness-uid u_ncoffwrkra
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { runNucMockRehearsal } from '../src/services/projects-sessions/nuc-offline-worker/nucOfflineRehearsal';
import {
	createTrackerCliDeps,
	executeNucOfflineTick
} from '../src/services/projects-sessions/nuc-offline-worker/nucOfflineRunner';

const enableFlagPath = join(homedir(), '.config', 'harness', 'nuc-offline-worker.enabled');
const defaultLogPath = join(
	homedir(),
	'.local',
	'state',
	'harness',
	'nuc-offline-worker',
	'decisions.jsonl'
);

function parseLogPath(argv: readonly string[]): string {
	const index = argv.indexOf('--log-path');
	return index >= 0 && argv[index + 1] ? argv[index + 1]! : defaultLogPath;
}

export function runMockRehearsal() {
	return runNucMockRehearsal(enableFlagPath, defaultLogPath);
}

if (import.meta.main) {
	const argv = process.argv.slice(2);
	const args = new Set(argv);
	if (args.has('--mock-rehearsal')) {
		const summary = runMockRehearsal();
		console.log(JSON.stringify(summary, null, 2));
		process.exit(summary.ok ? 0 : 1);
	}
	const enabled = args.has('--force-enabled') || existsSync(enableFlagPath);
	const dryRun = args.has('--dry-run');
	const logPath = parseLogPath(argv);
	const result = executeNucOfflineTick(createTrackerCliDeps(logPath), {
		enabled,
		dryRun,
		enableFlagPath,
		logPath
	});
	console.log(JSON.stringify(result, null, 2));
}
