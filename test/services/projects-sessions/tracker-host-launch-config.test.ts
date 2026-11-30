import { expect, test } from 'vitest';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import { readTrackerDuePreview } from '../../../src/services/projects-sessions/tracker-native-runtime-service/readTrackerDuePreview';
import {
	configuredLaunchRuntime,
	fixtureNow,
	launchFixtureItem,
	seedFailedRuns
} from '../../support/trackerLaunchConfigFixture';
import { idleHostResources } from '../../support/trackerHostResourceFixture';
import { withTempDir } from '../../support/temporary';

const minute = 60_000;

test('previews and admits only the item with an exclusive NUC reservation', () =>
	withTempDir('hnt-reserved-', async (root) => {
		const reservedItem = 'pilot00001';
		const other = 'pilot00002';
		const fixture = configuredLaunchRuntime(root, { reservedItem });
		const { database, runtime } = fixture;
		const reason = `Tracker host is reserved for item ${reservedItem}`;
		try {
			for (const itemId of [reservedItem, other]) {
				runtime.store.appendLocal({
					itemId,
					fields: {
						title: 'Add the synthetic export view',
						status: 'open',
						kind: 'task',
						project: 'Harness',
						computer: runtime.store.node,
						due: new Date(fixtureNow - minute).toISOString()
					}
				});
			}
			expect(readTrackerDuePreview(runtime)).toMatchObject({
				launches: [expect.objectContaining({ id: reservedItem, computer: 'dcnuc3' })],
				skipped: [expect.objectContaining({ id: other, reason })]
			});
			expect(database.prepare('SELECT id FROM runs').all()).toEqual([]);
			expect(await launchFixtureItem(fixture, other)).toBeUndefined();
			expect(runtime.scheduler!.runnerStatus().waiting_on).toBe(reason);
			expect(database.prepare('SELECT auto FROM items WHERE id = ?').get(other)).toEqual({
				auto: other
			});
			expect(await launchFixtureItem(fixture, reservedItem)).toBeDefined();
		} finally {
			database.close();
		}
	}));

test('a real launch learns from run history, as the pick preview does', () =>
	withTempDir('hnt-learn-', async (root) => {
		const fixture = configuredLaunchRuntime(root);
		try {
			seedFailedRuns(fixture.database, 'sonnet');
			expect(await launchFixtureItem(fixture, 'next200001')).toMatchObject({
				rung: 'opus',
				reason: expect.stringContaining('sonnet succeeded 0% on similar tasks')
			});
		} finally {
			fixture.database.close();
		}
	}));

test('configured learning, ladder, Claude window and default ETA reach the launch', () =>
	withTempDir('hnt-route-', async (root) => {
		const fixture = configuredLaunchRuntime(root, {
			launch: { defaultEtaMinutes: 30 },
			routing: {
				learning: { minSamples: 4 },
				claudeOnlyUntil: '2026-01-01T00:00:00Z',
				ladder: [{ id: 'sol', model: 'gpt-6.2-sol', effort: 'xhigh' }]
			}
		});
		try {
			seedFailedRuns(fixture.database, 'sol');
			expect(await launchFixtureItem(fixture, 'next200002')).toMatchObject({
				rung: 'sol',
				model: 'gpt-6.2-sol',
				reason: expect.not.stringContaining('succeeded'),
				eta_at: fixtureNow + 30 * minute
			});
			expect(fixture.options.ladderConfig).toMatchObject({
				autolaunch: { claudeOnlyUntil: '2026-01-01T00:00:00Z' }
			});
		} finally {
			fixture.database.close();
		}
	}));

test('configured run limits reach the dispatch policy', () =>
	withTempDir('hnt-limit-', async (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		const limits = {
			maxRetries: 3,
			defaultEtaMinutes: 30,
			stallMinutes: 10,
			maxRunMinutes: 90
		};
		try {
			const config = { driver: `${root}/driver`, repositories: {}, ...limits };
			expect(trackerHostLaunch(runtime.store, config).policy).toMatchObject(limits);
			expect(() => configuredLaunchRuntime(root, { launch: { maxRetries: -1 } })).toThrow();
			expect(() => configuredLaunchRuntime(root, { launch: { stallMinutes: 0 } })).toThrow();
			expect(() => configuredLaunchRuntime(root, { reservedItem: 'pilot0' })).toThrow();
		} finally {
			database.close();
		}
	}));

test('every dispatch tick refreshes the host memory reading before admission', () =>
	withTempDir('hnt-reading-', async (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		let refreshed = 0;
		const refresh = async () => void (refreshed += 1);
		const hostResources = { ...idleHostResources(), refresh };
		try {
			const config = { driver: '/bin/sh', repositories: {} };
			const { runner } = trackerHostLaunch(runtime.store, config, { hostResources });
			// This driver cannot list sessions; the reading must not depend on that listing.
			const tick = runner.refresh?.(new AbortController().signal, []);
			await expect(tick).rejects.toThrow('failed during inspect');
			expect(refreshed).toBe(1);
		} finally {
			database.close();
		}
	}));

test('a higher configured sample minimum keeps the first rung', () =>
	withTempDir('hnt-sample-', async (root) => {
		const fixture = configuredLaunchRuntime(root, { routing: { learning: { minSamples: 4 } } });
		try {
			seedFailedRuns(fixture.database, 'sonnet');
			expect(await launchFixtureItem(fixture, 'next200003')).toMatchObject({ rung: 'sonnet' });
		} finally {
			fixture.database.close();
		}
	}));
