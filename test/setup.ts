import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as SQLite from 'node:sqlite';
import { afterAll } from 'vitest';
import './support/gameWorkload';
const home = mkdtempSync(join(tmpdir(), 'harness-tests-analytics-'));
const bin = join(home, 'bin');
mkdirSync(bin, { recursive: true });
// No test without its own tracker stub may reach the live tracker CLI on PATH (n42n9b, 08aykq).
writeFileSync(join(bin, 'tracker'), '#!/bin/sh\necho "tracker disabled in tests" >&2\nexit 2\n', {
	mode: 0o755
});
process.env.PATH = `${bin}:${process.env.PATH ?? ''}`;
process.env.HARNESS_ANALYTICS_HOME = home;
process.env.PROJECT_REPORTS_HOME = join(home, 'reports');
process.env.PROJECT_REPORTS_ASSET_STORAGE = 'local';
// This computer's Tracker preference must not steer the models a test expects.
process.env.HARNESS_TRACKER_CONFIG = join(home, 'no-tracker.json');
// A fixture build's failed part is no real build's failure: its evidence stays in this run, or a
// doctor reads it from ~/.local/state as one (n42n9b: the token-stop test's ScheduleChip).
process.env.HARNESS_BUILD_EVIDENCE_DIR = join(home, 'build-failures');
afterAll(() => {
	traceResources();
	rmSync(home, { recursive: true, force: true });
});

/** Optional read-only CI diagnostics contain scheduling data, never command text or environment. */
function traceResources(): void {
	if (process.env.HARNESS_RESOURCE_PROGRESS !== '1') return;
	const path = join(
		process.env.HARNESS_RESOURCES_HOME ?? join(homedir(), '.codex', 'harness', 'resources'),
		'queue.sqlite'
	);
	if (!existsSync(path)) return;
	try {
		const { DatabaseSync } = createRequire(join(process.cwd(), 'resource-diagnostics.cjs'))(
			'node:sqlite'
		) as typeof SQLite;
		const db = new DatabaseSync(path, { readOnly: true });
		try {
			const rows = db.prepare('SELECT data FROM resource_jobs ORDER BY sequence').all() as Array<{
				data: string;
			}>;
			const jobs = rows.map((row) => JSON.parse(row.data) as Record<string, unknown>);
			if (!jobs.some((job) => job.state === 'queued')) return;
			const snapshot = db.prepare("SELECT data FROM resource_state WHERE id='snapshot'").get() as
				| { data: string }
				| undefined;
			const fields = [
				'id',
				'parentId',
				'state',
				'cpus',
				'memoryMiB',
				'ownerPid',
				'workerPid',
				'notice'
			];
			const waiting = jobs
				.slice(0, 32)
				.map((job) => Object.fromEntries(fields.map((key) => [key, job[key]])));
			console.error(
				'[harness resources] queue-state ' +
					JSON.stringify({
						inherited: {
							lease: process.env.HARNESS_RESOURCE_LEASE,
							cpus: process.env.HARNESS_RESOURCE_CPUS,
							memoryMiB: process.env.HARNESS_RESOURCE_MEMORY_MIB
						},
						snapshot: snapshot ? JSON.parse(snapshot.data) : null,
						jobs: waiting,
						total: jobs.length
					})
			);
		} finally {
			db.close();
		}
	} catch {
		console.error('[harness resources] Queue diagnostics unavailable');
	}
}
