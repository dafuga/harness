import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { persistDispatchRun } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { readTrackerSessionHealth } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { watchLaunchRequests } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { flagRecovery } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryFlag';
import { sendWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { cosMessage } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosMessage';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { emptyRecoveryState } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryHistory';
import { fixturePolicy, primary } from './trackerDispatcherFixture';

const baseNow = 1_800_000_000_000;
const signal = new AbortController().signal;

function seedOrphanRuns(store: TrackerPersistenceService, db: DatabaseSync) {
	store.appendLocal({
		itemId: 'zjhteppppp',
		fields: {
			title: 'Wayfinder conversion maps',
			status: 'open',
			kind: 'task',
			computer: primary,
			auto: 'tok-current',
			launch_source: 'manual'
		}
	});
	persistDispatchRun(
		store,
		{
			node: primary,
			id: 4403,
			item_id: 'zjhteppppp',
			auto_token: 'tok-old-orphan',
			launch_source: 'manual',
			attempt: 1,
			escalated_from: null,
			rung: 'ember',
			cli: 'muse',
			model: 'muse-ember-1.1',
			effort: 'max',
			pinned: false,
			kind: 'task',
			project: 'harness',
			reason: 'initial',
			state: 'queued',
			outcome: null,
			failure_reason: 'Tracker start lease denied: expired',
			queued_at: baseNow - 2_400_000,
			dispatch_at: baseNow - 2_400_000,
			started_at: null,
			ended_at: null,
			eta_at: null,
			revision: 0
		},
		primary
	);
	db.prepare(
		`INSERT INTO runs (id,item_id,auto_token,attempt,rung,cli,model,state,queued_at)
		 VALUES (4394,'zjhteppppp','tok-legacy-gemini',1,'neon','gemini','gemini-4-neon','queued',?)`
	).run(baseNow - 2_400_000);
}

export async function verifyOrphanReconciliationAndLaunchCorrelation() {
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, primary, { now: () => baseNow - 2_400_000 });
		const repo = new TrackerDispatchRepository(store, { now: () => baseNow });
		seedOrphanRuns(store, db);
		const items = new TrackerItemReadRepository(db, () => baseNow);
		const issues = readTrackerSessionHealth(store, items.list(), { panes: [], now: baseNow });
		expect(issues.some((i) => i.kind === 'launch-stuck' && i.reason.includes('#4403'))).toBe(false);
		const policy = fixturePolicy(() => baseNow, { node: primary });
		const scheduler = new TrackerDispatchSchedulerService(
			repo,
			new TrackerDispatcherService(repo, policy),
			{
				policy,
				runner: {
					start: async () => undefined,
					observe: async () => undefined,
					confirmNeverStarted: async () => true,
					confirmLegacyNeverStarted: async () => true
				}
			}
		);
		await scheduler.tick(signal);
		const runs = repo.readSnapshot('zjhteppppp').runs;
		expect(runs.find((r) => r.id === 4403)).toMatchObject({
			state: 'finished',
			outcome: 'abandoned',
			failure_reason: 'launch cancelled before startup'
		});
		expect(runs.find((r) => r.id === 4394)).toMatchObject({
			state: 'finished',
			outcome: 'abandoned'
		});
		const currentQueued = runs.find((r) => r.auto_token === 'tok-current')!;
		persistDispatchRun(
			store,
			{
				...currentQueued,
				failure_reason: 'Tracker start lease denied: expired',
				revision: currentQueued.revision + 1
			},
			primary
		);
		expect(watchLaunchRequests(store, baseNow, true)).toBe(true);
		const alert = Object.values(readWatchdogAlerts(store)).find(
			(a) => a.item_id === 'zjhteppppp' && a.kind === 'launch-queue-stuck'
		);
		expect(alert?.reason).toContain(`#${currentQueued.id}`);
		expect(alert?.reason).toContain('Tracker start lease denied: expired');
	} finally {
		db.close();
	}
}

export async function verifyFreshStartGraceAndCosRecoveryNotice() {
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, primary, { now: () => baseNow - 900_000 });
		new TrackerDispatchRepository(store, { now: () => baseNow });
		store.appendLocal({
			itemId: 'zjhteppppp',
			fields: {
				title: 'Wayfinder conversion maps',
				status: 'in_progress',
				kind: 'task',
				computer: primary,
				auto: 'tok-4714',
				launch_source: 'manual'
			}
		});
		db.prepare(
			`INSERT INTO runs (id,item_id,auto_token,attempt,rung,cli,model,state,queued_at,started_at)
			 VALUES (4714,'zjhteppppp','tok-4714',1,'neon','gemini','gemini-4-neon','running',?,?)`
		).run(baseNow - 60_000, baseNow - 45_000);
		const items = new TrackerItemReadRepository(db, () => baseNow);
		expect(readTrackerSessionHealth(store, items.list(), { panes: [], now: baseNow })).toEqual([]);
		const late = readTrackerSessionHealth(store, items.list(), {
			panes: [],
			now: baseNow + 360_000
		});
		expect(late).toContainEqual(
			expect.objectContaining({
				item_id: 'zjhteppppp',
				kind: 'missing',
				reason: expect.stringContaining('#4714')
			})
		);
		await assertCosRecoveryNotice(store, db, items);
	} finally {
		db.close();
	}
}

async function assertCosRecoveryNotice(
	store: TrackerPersistenceService,
	db: DatabaseSync,
	items: TrackerItemReadRepository
) {
	db.prepare(
		`UPDATE runs SET state='finished', outcome='failed', failure_reason='Error: Muse HTTP 402 billing_error', ended_at=? WHERE id=4714`
	).run(baseNow);
	flagRecovery(
		store,
		{
			item: items.getStored('zjhteppppp'),
			key: 'tracker_session_recovery:zjhteppppp',
			state: emptyRecoveryState
		},
		baseNow + 1000,
		'Muse HTTP 402 billing_error'
	);
	const sent: string[] = [];
	const driver = {
		scan: vi.fn(async () => []),
		nudge: vi.fn(async () => true),
		send: vi.fn(async (alerts: Parameters<typeof cosMessage>[0]) => {
			sent.push(cosMessage(alerts));
			return true;
		})
	};
	await sendWatchdogAlerts(store, driver, Object.values(readWatchdogAlerts(store)), signal);
	expect(sent).toHaveLength(1);
	expect(sent[0]).toContain('Muse HTTP 402 billing_error');
	expect(sent[0]).toContain('#4714');
	expect(sent[0]).toContain('failed');
}
