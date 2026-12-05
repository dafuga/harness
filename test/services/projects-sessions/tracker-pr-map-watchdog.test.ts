import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { withTempDir } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const minute = 60_000;
const hour = 60 * minute;
const baseTime = Date.parse('2026-12-05T15:00:00Z');
const signal = new AbortController().signal;

function makeWatchdogRuntime(
	root: string,
	{
		clock,
		pulls,
		maps
	}: {
		clock: () => number;
		pulls: () => Array<{
			repo: string;
			number: number;
			url: string;
			title: string;
			body?: string;
			headRefName?: string;
			updatedAt: string;
			state?: 'open' | 'closed' | 'merged';
		}>;
		maps: () => Array<{
			id: string;
			repo: string;
			number: number;
			title: string;
			percent: number;
			openPullNumbers?: readonly number[];
		}>;
	}
) {
	const db = new DatabaseSync(':memory:');
	const driver = join(root, 'watchdog-driver.cjs');
	writeFileSync(
		driver,
		`#!${process.execPath}
const op = process.argv[2];
require('node:fs').readFileSync(0, 'utf8');
process.stdout.write(JSON.stringify(op === 'watchdog-scan' ? [] : { sent: true }));
`,
		{ mode: 0o700 }
	);
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now: clock,
		hostEffects: {
			watchdog: { driver, chiefOfStaff: true }
		},
		prWatch: {
			pollIntervalMs: 0,
			readPulls: async () => pulls(),
			readMaps: async () => maps()
		}
	} as never);
	return { db, runtime };
}

test('stale-PR watchdog auto-creates checker at 30 min and raises CoS alert at 60 min if still unstarted', async () =>
	withTempDir('hnt-stale-pr-', async (root) => {
		let clock = baseTime;
		const pulls = [
			{
				repo: 'dafuga/harness',
				number: 1041,
				url: 'https://github.com/dafuga/harness/pull/1041',
				title: 'fix: open one tool-fix',
				body: 'Part of #899',
				headRefName: 'build/4kb7gs-tool-fix',
				updatedAt: new Date(baseTime).toISOString(),
				state: 'open' as const
			}
		];
		const { db, runtime } = makeWatchdogRuntime(root, {
			clock: () => clock,
			pulls: () => pulls,
			maps: () => []
		});
		try {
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

			// At 20 min: nothing created, no CoS alert
			clock = baseTime + 20 * minute;
			await runtime.watchdog!.tick(signal);
			expect(db.prepare('SELECT count(*) AS count FROM items').get()).toEqual({ count: 1 });
			expect(runtime.watchdog!.alerts()).toEqual([]);

			// At 35 min: checker auto-created, still no stale-pr CoS alert
			clock = baseTime + 35 * minute;
			await runtime.watchdog!.tick(signal);
			const checkers = db
				.prepare("SELECT id, priority, model, auto, notes FROM items WHERE id <> '4kb7gsitem'")
				.all() as Array<{
				id: string;
				priority: string;
				model: string | null;
				auto: string | null;
				notes: string | null;
			}>;
			expect(checkers).toHaveLength(1);
			expect(checkers[0].priority).toBe('high');
			expect(checkers[0].model).toBe('gemini-4-hydrogen:high');
			expect(checkers[0].auto).toBeTruthy();
			expect(checkers[0].notes).toContain('1041');
			expect(runtime.watchdog!.alerts().filter((a) => a.kind === 'stale-pr')).toEqual([]);

			// At 65 min with checker still unstarted and no PR activity: CoS alert fires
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
		const pulls = [
			{
				repo: 'dafuga/harness',
				number: 987,
				url: 'https://github.com/dafuga/harness/pull/987',
				title: 'fix: slot fixtures',
				body: 'Part of #902 (map #899)',
				updatedAt: new Date(baseTime).toISOString(),
				state: 'open' as const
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
					title: 'Wayfinder map: page commands',
					percent,
					openPullNumbers: [987]
				}
			]
		});
		try {
			await runtime.watchdog!.tick(signal);
			expect(
				runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled')
			).toEqual([]);

			clock = baseTime + 2 * hour + minute;
			await runtime.watchdog!.tick(signal);
			const alerts = runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled');
			expect(alerts).toHaveLength(1);
			expect(alerts[0].reason).toContain('#899');
			expect(alerts[0].reason).toContain('28%');
			expect(alerts[0].reason).toContain('#987');

			// When progress moves to 35%, the alert clears and the 2h timer resets
			percent = 35;
			clock += 5 * minute;
			await runtime.watchdog!.tick(signal);
			expect(
				runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled')
			).toEqual([]);
		} finally {
			db.close();
		}
	}));

test('replays 5 Dec case in mock mode: 8 waiting PRs on map #899 stuck at 28%', async () =>
	withTempDir('hnt-5dec-replay-', async (root) => {
		const waitingPrNumbers = [987, 992, 1027, 1041, 1044, 1045, 1046, 1062];
		let clock = baseTime;
		const pulls = waitingPrNumbers.map((num, idx) => ({
			repo: 'dafuga/harness',
			number: num,
			url: `https://github.com/dafuga/harness/pull/${num}`,
			title: `fix: page command #${num}`,
			body: `Part of #90${idx} (map #899)`,
			headRefName: `build/pr${num}-fix`,
			updatedAt: new Date(baseTime - (idx + 1) * 45 * minute).toISOString(),
			state: 'open' as const
		}));

		const { db, runtime } = makeWatchdogRuntime(root, {
			clock: () => clock,
			pulls: () => pulls,
			maps: () => [
				{
					id: 'dafuga/harness#899',
					repo: 'dafuga/harness',
					number: 899,
					title: 'Wayfinder map: Harness design, plan and build commands assemble every page',
					percent: 28,
					openPullNumbers: waitingPrNumbers
				}
			]
		});

		try {
			// Seed 8 open items for the 8 PRs + 1 unrelated non-map item
			for (const [idx, num] of waitingPrNumbers.entries()) {
				const id = `item${String(num).padStart(6, '0')}`;
				runtime.store.appendLocal({
					itemId: id,
					fields: {
						title: `dafuga/harness #90${idx}: page slice for PR #${num}`,
						kind: 'task',
						status: 'in_progress',
						project: 'harness',
						priority: 'normal',
						notes: `Part of #899. PR https://github.com/dafuga/harness/pull/${num}`
					}
				});
			}
			runtime.store.appendLocal({
				itemId: 'other00001',
				fields: {
					title: 'Unrelated chore',
					kind: 'task',
					status: 'open',
					project: 'harness',
					priority: 'normal',
					auto: 'tok-other',
					computer: node,
					launch_target: node
				}
			});

			// First 4 items send "ready for check" alerts; remaining 4 sit stale > 30 min with no checker
			for (const num of waitingPrNumbers.slice(0, 4)) {
				const id = `item${String(num).padStart(6, '0')}`;
				const res = await runtime.items.handle(
					new Request(`http://tracker.invalid/items/${id}/alert`, {
						method: 'POST',
						body: JSON.stringify({ text: 'ready for check' })
					})
				);
				expect(res.status).toBe(200);
			}

			// Tick at t=0 (records map #899 at 28%, creates stale-PR checkers for PRs 1044..1062 since updatedAt is >=45m old)
			await runtime.watchdog!.tick(signal);

			// Advance 2h05m with #899 unchanged at 28%
			clock += 2 * hour + 5 * minute;
			await runtime.watchdog!.tick(signal);

			// All 8 PRs now have auto-created checker items on gemini-4-hydrogen:high with strict review brief
			const checkers = db
				.prepare("SELECT id, title, model, explicit_model, auto, notes FROM items WHERE title LIKE 'Check%'")
				.all() as Array<{
				id: string;
				title: string;
				model: string | null;
				explicit_model: string | null;
				auto: string | null;
				notes: string | null;
			}>;
			expect(checkers).toHaveLength(8);
			for (const num of waitingPrNumbers) {
				const found = checkers.find((c) => c.notes?.includes(`/pull/${num}`));
				expect(found, `checker for PR #${num}`).toBeDefined();
				expect(found!.model).toBe('gemini-4-hydrogen:high');
				expect(found!.auto).toBeTruthy();
			}

			// Map #899 progress watchdog raised CoS alert naming all 8 waiting PRs
			const mapAlerts = runtime
				.watchdog!.alerts()
				.filter((a) => a.kind === 'map-progress-stalled');
			expect(mapAlerts).toHaveLength(1);
			expect(mapAlerts[0].reason).toContain('#899');
			expect(mapAlerts[0].reason).toContain('28%');
			for (const num of waitingPrNumbers) {
				expect(mapAlerts[0].reason).toContain(`#${num}`);
			}

			// #899 checkers rank ahead of unrelated normal non-map work in the launch queue
			const dispatchRepo = new TrackerDispatchRepository(runtime.store, {
				policy: {
					mapPriority: ['dafuga/harness#899', 'dafuga/harness#973']
				} as never
			});
			const candidates = dispatchRepo.candidates();
			const otherIdx = candidates.findIndex((c) => c.id === 'other00001');
			expect(otherIdx).toBe(8);
		} finally {
			db.close();
		}
	}));
