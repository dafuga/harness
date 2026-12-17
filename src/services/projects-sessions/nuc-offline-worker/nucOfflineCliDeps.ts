// @harness-uid u_ncoffwrkra
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import type {
	NucOfflineRunnerDeps,
	RawTrackerAutolaunch,
	RawTrackerItem,
	RawTrackerRun,
	RawTrackerStatus
} from './nucOfflineRunner.types';

const TRACKER_MAX_BUFFER = 64 * 1024 * 1024;

function runTrackerJson<T>(args: readonly string[]): T {
	const result = spawnSync('tracker', args, { encoding: 'utf8', maxBuffer: TRACKER_MAX_BUFFER });
	if (result.status !== 0)
		throw new Error(result.stderr.trim() || `tracker ${args.join(' ')} failed`);
	return JSON.parse(result.stdout) as T;
}

function runTrackerCommand(args: readonly string[]): void {
	const result = spawnSync('tracker', args, { encoding: 'utf8', maxBuffer: TRACKER_MAX_BUFFER });
	if (result.status !== 0)
		throw new Error(result.stderr.trim() || `tracker ${args.join(' ')} failed`);
}

function unwrapArray<T>(value: unknown, key: string): T[] {
	if (Array.isArray(value)) return value as T[];
	if (value && typeof value === 'object') {
		const nested = (value as Record<string, unknown>)[key];
		if (Array.isArray(nested)) return nested as T[];
	}
	return [];
}

export function createTrackerCliDeps(logPath: string): NucOfflineRunnerDeps {
	return {
		readStatus: () => runTrackerJson<RawTrackerStatus>(['status', '--json']),
		readAutolaunch: () => {
			try {
				return runTrackerJson<RawTrackerAutolaunch>(['autolaunch', 'status']);
			} catch {
				return null;
			}
		},
		readItems: () => unwrapArray<RawTrackerItem>(runTrackerJson(['list', '--json']), 'items'),
		readRuns: () => unwrapArray<RawTrackerRun>(runTrackerJson(['runs', '--json']), 'runs'),
		updateItem: (itemId, computer, model) =>
			runTrackerCommand(['update', itemId, '--computer', computer, '--model', model]),
		launchItem: (itemId) => runTrackerCommand(['launch', itemId]),
		appendLog: (line) => {
			mkdirSync(dirname(logPath), { recursive: true });
			appendFileSync(logPath, `${line}\n`, 'utf8');
		},
		now: () => Date.now()
	};
}
