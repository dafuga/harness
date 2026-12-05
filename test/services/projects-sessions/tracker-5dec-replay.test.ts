import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { withTempDir } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const minute = 60_000;
const hour = 60 * minute;
const baseTime = Date.parse('2026-12-05T15:00:00Z');
const signal = new AbortController().signal;
const waitingPrNumbers = [987, 992, 1027, 1041, 1044, 1045, 1046, 1062];

function setupReplayRuntime(root: string, now: () => number) {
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
	const maps = [
		{
			id: 'dafuga/harness#899',
			repo: 'dafuga/harness',
			number: 899,
			title: 'Wayfinder map: Harness design, plan and build commands assemble every page',
			percent: 28,
			openPullNumbers: waitingPrNumbers
		}
	];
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
		now,
		hostEffects: { watchdog: { driver, chiefOfStaff: true } },
		prWatch: { pollIntervalMs: 0, readPulls: async () => pulls, readMaps: async () => maps }
	} as never);
	return { db, runtime };
}

async function seedWaitingItems(runtime: TrackerNativeRuntimeService) {
	for (const [idx, num] of waitingPrNumbers.entries()) {
		runtime.store.appendLocal({
			itemId: `item${String(num).padStart(6, '0')}`,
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
	for (const num of waitingPrNumbers.slice(0, 4)) {
		const res = await runtime.items.handle(
			new Request(`http://tracker.invalid/items/item${String(num).padStart(6, '0')}/alert`, {
				method: 'POST',
				body: JSON.stringify({ text: 'ready for check' })
			})
		);
		expect(res.status).toBe(200);
	}
}

test('replays 5 Dec case in mock mode: 8 waiting PRs on map #899 stuck at 28%', async () =>
	withTempDir('hnt-5dec-replay-', async (root) => {
		let clock = baseTime;
		const { db, runtime } = setupReplayRuntime(root, () => clock);
		try {
			await seedWaitingItems(runtime);
			await runtime.watchdog!.tick(signal);
			clock += 2 * hour + 5 * minute;
			await runtime.watchdog!.tick(signal);

			const checkers = db
				.prepare("SELECT model, auto, notes FROM items WHERE title LIKE 'Check%'")
				.all() as Array<{ model: string | null; auto: string | null; notes: string | null }>;
			expect(checkers).toHaveLength(8);
			for (const num of waitingPrNumbers) {
				const found = checkers.find((c) => c.notes?.includes(`/pull/${num}`));
				expect(found, `checker for PR #${num}`).toBeDefined();
				expect(found!.model).toBe('gemini-4-hydrogen:high');
				expect(found!.auto).toBeTruthy();
			}

			const mapAlerts = runtime.watchdog!.alerts().filter((a) => a.kind === 'map-progress-stalled');
			expect(mapAlerts).toHaveLength(1);
			expect(mapAlerts[0].reason).toContain('#899');
			expect(mapAlerts[0].reason).toContain('28%');
			for (const num of waitingPrNumbers) expect(mapAlerts[0].reason).toContain(`#${num}`);

			const dispatchRepo = new TrackerDispatchRepository(runtime.store, {
				policy: { mapPriority: ['dafuga/harness#899', 'dafuga/harness#973'] }
			});
			expect(dispatchRepo.candidates().findIndex((c) => c.id === 'other00001')).toBe(8);
		} finally {
			db.close();
		}
	}));
