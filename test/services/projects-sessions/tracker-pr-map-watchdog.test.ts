import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { withTempDir } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const minute = 60_000;
const hour = 60 * minute;
const baseTime = Date.parse('2026-12-05T15:00:00Z');
const signal = new AbortController().signal;

type WatchedPull = {
	repo: string;
	number: number;
	url: string;
	title: string;
	body?: string;
	headRefName?: string;
	updatedAt: string;
	state?: 'open' | 'closed' | 'merged';
};

type WatchedMap = {
	id: string;
	repo: string;
	number: number;
	title: string;
	percent: number;
	openPullNumbers?: readonly number[];
};

function makeWatchdogRuntime(
	root: string,
	{
		clock,
		pulls,
		maps
	}: { clock: () => number; pulls: () => WatchedPull[]; maps: () => WatchedMap[] }
) {
	const db = new DatabaseSync(':memory:');
	const driver = join(root, 'watchdog-driver.cjs');
	writeFileSync(
		driver,
		`#!${process.execPath}\nconst op = process.argv[2];\nrequire('node:fs').readFileSync(0, 'utf8');\nprocess.stdout.write(JSON.stringify(op === 'watchdog-scan' ? [] : { sent: true }));\n`,
		{ mode: 0o700 }
	);
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now: clock,
		hostEffects: { watchdog: { driver, chiefOfStaff: true } },
		prWatch: { pollIntervalMs: 0, readPulls: async () => pulls(), readMaps: async () => maps() }
	} as never);
	return { db, runtime };
}

function stalePullFixture(): WatchedPull[] {
	return [
		{
			repo: 'dafuga/harness',
			number: 1041,
			url: 'https://github.com/dafuga/harness/pull/1041',
			title: 'fix: open one tool-fix',
			body: 'Part of #899',
			headRefName: 'build/4kb7gs-tool-fix',
			updatedAt: new Date(baseTime).toISOString(),
			state: 'open'
		}
	];
}

function seedStalePullItem(runtime: TrackerNativeRuntimeService) {
	runtime.store.appendLocal({
		itemId: '4kb7gsitem',
		fields: {
			title: 'dafuga/harness #901: open one tool-fix',
			kind: 'task',
			status: 'in_progress',
			project: 'harness',
			priority: 'high',
			notes: 'Part of #899. PR: https://github.com/dafuga/harness/pull/1041'
		}
	});
}

test('stale-PR watchdog auto-creates checker at 30 min and raises CoS alert at 60 min if still unstarted', async () =>
	withTempDir('hnt-stale-pr-', async (root) => {
		let clock = baseTime;
		const { db, runtime } = makeWatchdogRuntime(root, {
			clock: () => clock,
			pulls: stalePullFixture,
			maps: () => []
		});
		try {
			seedStalePullItem(runtime);
			clock = baseTime + 20 * minute;
			await runtime.watchdog!.tick(signal);
			expect(db.prepare('SELECT count(*) AS count FROM items').get()).toEqual({ count: 1 });
			expect(runtime.watchdog!.alerts()).toEqual([]);

			clock = baseTime + 35 * minute;
			await runtime.watchdog!.tick(signal);
			const checkers = db
				.prepare("SELECT priority, model, auto, notes FROM items WHERE id <> '4kb7gsitem'")
				.all() as Array<{
				priority: string;
				model: string | null;
				auto: string | null;
				notes: string | null;
			}>;
			expect(checkers).toHaveLength(1);
			expect(checkers[0]).toMatchObject({ priority: 'high', model: 'gemini-4-hydrogen:high' });
			expect(checkers[0].auto).toBeTruthy();
			expect(checkers[0].notes).toContain('1041');
			expect(runtime.watchdog!.alerts().filter((a) => a.kind === 'stale-pr')).toEqual([]);

			clock = baseTime + 65 * minute;
			await runtime.watchdog!.tick(signal);
			const staleAlerts = runtime.watchdog!.alerts().filter((a) => a.kind === 'stale-pr');
			expect(staleAlerts).toHaveLength(1);
			expect(staleAlerts[0].reason).toContain('1041');
			expect(staleAlerts[0].reason).toContain('4kb7gsitem');
		} finally {
			db.close();
		}
	}));

test('map progress watchdog alerts CoS after 2h unchanged % with open PRs and resets when % changes', async () =>
	withTempDir('hnt-map-watchdog-', async (root) => {
		let clock = baseTime;
		let percent = 28;
		const pulls: WatchedPull[] = [
			{
				repo: 'dafuga/harness',
				number: 987,
				url: 'https://github.com/dafuga/harness/pull/987',
				title: 'fix: slot fixtures',
				body: 'Part of #902 (map #899)',
				updatedAt: new Date(baseTime).toISOString(),
				state: 'open'
			}
		];
		const { db, runtime } = makeWatchdogRuntime(root, {
			clock: () => clock,
			pulls: () => pulls,
			maps: () => [
				{
					id: 'dafuga/harness#899',
					repo: 'dafuga/harness',
					number: 899,
					title: 'Wayfinder map',
					percent,
					openPullNumbers: [987]
				}
			]
		});
		try {
			await runtime.watchdog!.tick(signal);
			expect(runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled')).toEqual(
				[]
			);

			clock = baseTime + 2 * hour + minute;
			await runtime.watchdog!.tick(signal);
			const alerts = runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled');
			expect(alerts).toHaveLength(1);
			expect(alerts[0].reason).toContain('#899');
			expect(alerts[0].reason).toContain('28%');
			expect(alerts[0].reason).toContain('#987');

			percent = 35;
			clock += 5 * minute;
			await runtime.watchdog!.tick(signal);
			expect(runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled')).toEqual(
				[]
			);
		} finally {
			db.close();
		}
	}));
