import { AsyncLocalStorage } from 'node:async_hooks';
import { appendFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { timeLine } from '@dafuga01/factory-runtime/modules/timeLine';
import type { TimeLineRun } from '@dafuga01/factory-runtime/modules/timeLine.types';
import { buildTiming, timingSnapshot } from '../../../../utils/development-tooling/buildTiming';

const line = timeLine({
	stages: {
		...{ queue: 'queue', memory: 'queue', ci: 'queue', pool: 'pool_start', prototype: 'checkout' },
		...{ selection: 'select', model: 'model', capture: 'capture', score: 'score', units: 'tests' },
		...{ preview: 'preview', pr: 'push', landing: 'merge', merge: 'merge' },
		...{ 'read-change': 'checkout', 'select-units': 'select', 'run-units': 'tests' },
		...{ 'compare-with-main': 'compare', 'name-worse-parts': 'compare', 'merge-change': 'merge' },
		...{ 'code-part': 'model', 'propose-edits': 'model', 'test-part-and-eye-review': 'capture' },
		...{ 'measure-parts': 'capture', 'keep-better-round': 'compare', 'publish-branch': 'push' },
		...{ 'write-initial-receipt': 'push', 'finish-build': 'push', 'land-page': 'merge' }
	},
	targets: { direct: 30, sweep: 300, component: 60, page: 300, refine: 300, land: 60 }
});
type Units = { unit: string; ms: number; reused: boolean; host?: string }[];
const units = new AsyncLocalStorage<Units>();

interface TimedRun {
	kind: string;
	what: string;
	item?: string;
	/** A mock run says nothing about real times. */
	mock?: boolean;
}

/** Results of the unit engine, so a line can count them and name the slowest. */
export function noteUnits(rows: readonly { id: string; elapsedMs?: number }[], reused = false) {
	units
		.getStore()
		?.push(...rows.map(({ id, elapsedMs = 0 }) => ({ unit: id, ms: elapsedMs, reused })));
}

const results: Record<string, TimeLineRun['result']> = {
	...{ merged: 'pass', landed: 'pass', passed: 'pass', review: 'review' },
	...{ blocked: 'fail', failed: 'fail', refused: 'stopped', retry: 'stopped', stopped: 'stopped' }
};

/** Tests never write to the shared file; they name their own. */
function timesFile(env = process.env) {
	if (env.HARNESS_TIMES_FILE) return env.HARNESS_TIMES_FILE;
	return env.VITEST ? undefined : join(homedir(), '.local/state/harness/hub-times.jsonl');
}

/** Time is only information, so a line that cannot be written never fails the run. */
function writeLine(run: TimedRun, seen: Units, result: TimeLineRun['result']) {
	const file = timesFile();
	if (!file || run.mock) return;
	try {
		const { wallMs, events } = timingSnapshot(run.what);
		const spans = events.map(({ phase, part, startMs, elapsedMs }) => ({
			name: phase === 'step' || part === 'preview' ? (part ?? phase) : phase,
			unit: part,
			...{ startMs, elapsedMs }
		}));
		const { kind, what, item = null } = run;
		const text = line({
			...{ at: new Date().toISOString(), kind, what, item, result, spans, units: seen },
			host: process.platform === 'darwin' ? 'mac' : 'nuc',
			workers: null,
			totalMs: wallMs
		});
		mkdirSync(dirname(file), { recursive: true });
		appendFileSync(file, `${JSON.stringify(text)}\n`);
	} catch (error) {
		console.error(`Timing line not written: ${error instanceof Error ? error.message : error}`);
	}
}

/** Run a landing or build and leave one timing line, also when it fails. */
export function timedRun<T extends object>(run: TimedRun, call: () => Promise<T>, out?: string) {
	const seen: Units = [];
	const measured = async () => {
		let result: TimeLineRun['result'] = 'stopped';
		try {
			const value = await units.run(seen, call);
			const status = 'status' in value ? String(value.status) : '';
			result = results[status] ?? 'fail';
			return value;
		} finally {
			writeLine(run, seen, result);
		}
	};
	return buildTiming(run.what, measured, out);
}
