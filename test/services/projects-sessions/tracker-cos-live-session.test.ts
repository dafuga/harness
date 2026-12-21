import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	WatchdogPaneService,
	watchdogManualPrefix
} from '../../../src/services/projects-sessions/WatchdogPaneService';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { WatchdogRecoveryService } from '../../../src/services/projects-sessions/WatchdogRecoveryService';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { recordLiveTmuxSessions } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerExpectedWait';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { readTrackerSessionHealth } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { trackerHandSession } from '../../../src/utils/projects-sessions/trackerSessionNames';
import { seedEndedReceipt } from '../../support/trackerSessionRecoveryFixture';

const host = 'daniel-primary-mbp';
const now = 1_800_000_000_000;

function cosPane(name: string): WatchdogPane {
	return {
		name,
		key: name,
		createdAt: now - 600_000,
		activity: now,
		live: true,
		attached: false,
		ready: true,
		readable: false,
		runnerSocket: false,
		x: 0,
		y: 0,
		screen: null
	};
}

test('hand-started cos-<id> tmux session counts as live for session health and recovery, while bare cos does not', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, host, { now: () => now - 720_000 });
	store.appendLocal({
		itemId: '2dc1pvvedh',
		fields: { title: 'Hub lead', status: 'in_progress', kind: 'task', computer: host }
	});
	const items = new TrackerItemReadRepository(db);
	expect(watchdogManualPrefix('cos-2dc1pv')).toBe('2dc1pv');
	expect(watchdogManualPrefix('cos')).toBeUndefined();
	expect(new WatchdogPaneService().isManual(cosPane('cos-2dc1pv'))).toBe(true);
	expect(
		trackerHandSession([{ session: 'cos-2dc1pv', window: 'claude' }], { id: '2dc1pvvedh' })
	).toBe(true);
	expect(
		readTrackerSessionHealth(store, items.list(), { panes: [cosPane('cos-2dc1pv')], now })
	).toEqual([]);
	expect(
		readTrackerSessionHealth(store, items.list(), {
			panes: [],
			windows: [{ session: 'cos-2dc1pv', window: 'claude' }],
			now
		})
	).toEqual([]);
	const plan = new WatchdogRecoveryService().plan({
		host,
		now,
		item: {
			id: '2dc1pvvedh',
			title: 'Live lead',
			status: 'in_progress',
			type: 'task',
			target: host
		},
		items: [{ id: '2dc1pvvedh', title: 'Hub lead', status: 'in_progress' }],
		panes: [cosPane('cos-2dc1pv')],
		localRuns: [],
		history: [],
		launcherEnabled: true,
		repoExists: true
	});
	expect(plan).toEqual({ id: '2dc1pvvedh', computer: host, action: 'live' });
});

test('live cos-<id> session on upstream prevents dependency-failed alerts from an older abandoned run', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, host, { now: () => now - 600_000 });
	ensureTrackerRunSchema(db);
	store.appendLocal({
		itemId: '2dc1pvvedh',
		fields: { title: 'Hub lead', status: 'in_progress', kind: 'task', computer: host }
	});
	store.appendLocal({
		itemId: 'gkq194sdct',
		fields: {
			title: 'Waiting task',
			status: 'blocked',
			blocked_on: '2dc1pvvedh',
			blocked_reason: 'waiting on 2dc1pv',
			owner: 'Chief of Staff',
			kind: 'task',
			computer: host
		}
	});
	seedEndedReceipt(db, {
		itemId: '2dc1pvvedh',
		now: now - 300_000,
		outcome: 'abandoned',
		reason: 'launch cancelled before startup'
	});
	recordLiveTmuxSessions(store, [], [{ session: 'cos-2dc1pv' }], now);
	sweepDependencyWaits(store, now);
	const alerts = Object.values(readWatchdogAlerts(store)).filter(
		({ item_id, kind }) => item_id === 'gkq194sdct' && kind === dependencyWaitAlertKind
	);
	expect(alerts).toEqual([]);
	const notes = new TrackerItemReadRepository(db).getStored('gkq194sdct').notes_log;
	expect(notes.some(({ text }) => text.includes('exited abandoned'))).toBe(false);
});
