import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Isolated files may use successive PIDs; count overlapping work, not lifetime PIDs. */
function peakWorkers(cwd: string): number {
	let peak = 0;
	const active = new Set<string>();
	let events: string[] = [];
	try {
		events = readFileSync(join(cwd, 'workers.log'), 'utf8').trim().split('\n');
	} catch {
		return -1;
	}
	for (const event of events) {
		const [kind, id] = event.split(' ');
		if (kind === 'start') active.add(id);
		else active.delete(id);
		peak = Math.max(peak, active.size);
	}
	return events.length === 6 && active.size === 0 ? peak : -1;
}

/**
 * How long one Vitest run may take, inside the 60 s each test allows: a blocking spawn cannot be
 * stopped by the test's own timeout, so the run is killed here and fails the guard as timed out.
 */
const runLimit = 45_000;

/** A normal `vitest run` from `cwd`: its exit code and the test files it ran, relative to `root`. */
export function runVitestWorkspace(root: string, cwd: string) {
	const report = join(root, `report-${Math.random().toString(36).slice(2)}.json`);
	const env = Object.fromEntries(
		Object.entries(process.env).filter(
			([name]) => !/^(?:VITEST|HARNESS_AGENT_ID$|HARNESS_RESOURCE_UNIT_WORKERS$)/.test(name)
		)
	);
	const ran = spawnSync(
		'bun',
		['x', 'vitest', 'run', '--reporter=json', `--outputFile=${report}`],
		{
			cwd,
			env: {
				...env,
				NO_COLOR: '1',
				HARNESS_RESOURCE_CPUS: '3',
				HARNESS_RESOURCE_MEMORY_MIB: '1792'
			},
			encoding: 'utf8',
			timeout: runLimit,
			killSignal: 'SIGKILL'
		}
	);
	let files: Array<[string, string]> = [];
	try {
		const parsed = JSON.parse(readFileSync(report, 'utf8')) as {
			testResults: Array<{ name: string; status: string }>;
		};
		files = parsed.testResults.map((item) => [item.name.slice(root.length + 1), item.status]);
	} catch {
		files = [];
	}
	const timedOut = ran.error !== undefined && 'code' in ran.error && ran.error.code === 'ETIMEDOUT';
	return {
		timedOut,
		status: ran.status,
		files,
		workers: peakWorkers(cwd),
		output: `${ran.stdout}${ran.stderr}`
	};
}
