import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerHostPressureHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostResourceAdmission';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';
import { withTempDir } from '../../support/temporary';

const baseNow = 1780000000000;
const signal = new AbortController().signal;

function seedAutomaticTask(
	runtime: TrackerNativeRuntimeService,
	id: string,
	project: string,
	createdAt: string
) {
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: id,
			kind: 'task',
			status: 'open',
			project,
			auto: `${id}-token`,
			launch_source: 'automatic',
			launch_target: primary,
			computer: primary,
			created_at: createdAt
		}
	});
}

function createStarvationFixture(root: string, getClock: () => number) {
	const database = new DatabaseSync(':memory:');
	const started: string[] = [];
	let midTickReason: string | undefined;
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => {
		started.push(run.item_id);
		return {
			type: 'session',
			session: { key, id: `live-${run.item_id}`, startedAt: getClock(), state: 'live' }
		};
	});
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now: getClock,
		hostEffects: {
			launch: {
				driver: '/unused-fixture',
				repositories: {
					missingproj: { repo: join(root, 'does-not-exist'), platform: 'macos' },
					harness: { repo: root, platform: 'macos' }
				}
			}
		},
		dispatch: {
			policy: fixturePolicy(getClock),
			runner: {
				start,
				observe: async () => undefined,
				refresh: async () => {
					if (started.length > 0)
						midTickReason = runtime.scheduler
							?.status(0)
							.stuck.find(({ id }) => id === 'missing001')?.reason;
				}
			}
		}
	});
	return { database, runtime, started, midTickReason: () => midTickReason };
}

test('a ready automatic item starts or reports a clear hold reason within 5 minutes behind held head items', () =>
	withTempDir('tracker-queue-starvation-', async (root) => {
		let clock = baseNow;
		const { database, runtime, started, midTickReason } = createStarvationFixture(
			root,
			() => clock
		);
		const scheduler = runtime.scheduler!;
		try {
			seedAutomaticTask(runtime, 'missing001', 'missingproj', '2026-12-20T02:00:00.000Z');
			seedAutomaticTask(runtime, 'missing002', 'missingproj', '2026-12-20T02:01:00.000Z');
			seedAutomaticTask(runtime, 'ready00001', 'harness', '2026-12-20T02:02:00.000Z');
			seedAutomaticTask(runtime, 'ready00002', 'harness', '2026-12-20T02:03:00.000Z');
			const deadline = clock + 5 * 60_000;
			for (let tick = 0; tick < 2 && clock < deadline; tick++) {
				clock += 5_000;
				await scheduler.tick(signal);
			}
			expect(started).toEqual(['ready00001', 'ready00002']);
			expect(midTickReason()).toBe('Tracker repository checkout is unavailable on this computer');
			clock += 65_000;
			expect(clock).toBeLessThan(deadline);
			await scheduler.tick(signal);
			const stuckReasons = Object.fromEntries(
				scheduler.status(0).stuck.map(({ id, reason }) => [id, reason])
			);
			expect(stuckReasons).toEqual({
				missing001: 'Tracker repository checkout is unavailable on this computer',
				missing002: 'Tracker repository checkout is unavailable on this computer'
			});
		} finally {
			database.close();
		}
	}));

test('live host pressure admission still rejects a missing managed repository checkout', () =>
	withTempDir('tracker-missing-checkout-', (root) => {
		const hold = trackerHostPressureHold(
			primary,
			{
				managed: { tmux: '/usr/bin/tmux', stateDirectory: root, trackerBinDirectory: root },
				repositories: {}
			},
			{
				resources: {
					cores: () => 8,
					load: () => [1, 1] as const,
					memory: () => ({ availableMB: 8192, freePercent: 50 }),
					volume: () => ({ freeGB: 100, inodeFreePercent: 90 })
				},
				route: { repo: join(root, 'does-not-exist'), platform: 'macos' }
			}
		);
		expect(hold).toBe(`Tracker repository checkout is missing on ${primary}`);
	}));
