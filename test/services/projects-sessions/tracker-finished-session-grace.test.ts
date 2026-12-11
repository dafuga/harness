import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import type { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { closeFinishedTrackerSessions } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerFinishedSessions';
import { readTrackerSlotState } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSlotInvariants';

const minute = 60_000;
const baseTime = Date.parse('2026-12-11T05:00:00Z');

function seedFinishedRun(database: DatabaseSync, store: TrackerPersistenceService) {
	ensureTrackerRunSchema(database);
	store.appendLocal({
		itemId: '19tr3kp2xe',
		fields: { title: 'GitHub #2635', kind: 'task', status: 'done' }
	});
	database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, attempt, cli, rung, model, state, outcome,
			queued_at, started_at, ended_at, tmux, watch_pane, session_id)
		VALUES (3942, '19tr3kp2xe', 'tok-1', 1, 'gemini', 'gemini-4-neon', 'gemini-4-neon',
			'finished', 'done', ?, ?, ?, 'auto-19tr3k-r3942', 'harness-daniel-primary-mbp:%9', NULL)`
		)
		.run(baseTime - 10 * minute, baseTime - 9 * minute, baseTime);
}

function finishedPane(overrides: Partial<WatchdogPane> = {}): WatchdogPane {
	return {
		key: 'harness-daniel-primary-mbp:%9',
		name: 'auto-19tr3k-r3942',
		ready: true,
		readable: true,
		live: true,
		attached: false,
		runnerSocket: true,
		createdAt: baseTime - 9 * minute,
		activity: baseTime,
		currentCommand: 'agy',
		screen: 'Final summary printed without matching empty composer\n',
		x: 0,
		y: 1,
		...overrides
	};
}

test('force-closes a silent finished pane before the 5-minute watchdog leak threshold', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {
		now: () => baseTime,
		databaseId: () => 'fixture-finished'
	});
	try {
		seedFinishedRun(database, store);
		const closeIdle = vi.fn().mockImplementation(async ({ force }) => Boolean(force));
		const tmux = { closeIdle } as unknown as TrackerTmuxAdapter;
		const pane = finishedPane();

		// At 3 minutes after finish (under the 5-minute watchdog limit), force-close must fire.
		const atThreeMinutes = baseTime + 3 * minute;
		await closeFinishedTrackerSessions(
			store,
			{ tmux, panes: [pane], node: 'daniel-primary-mbp', now: atThreeMinutes },
			new AbortController().signal
		);
		expect(closeIdle).toHaveBeenCalledWith(
			expect.objectContaining({ cli: 'gemini', force: true, keepBackground: false }),
			expect.any(AbortSignal)
		);
		const slots = readTrackerSlotState(store, [], { now: baseTime + 6 * minute, cap: 8 });
		expect(slots.violations).toEqual([]);
	} finally {
		database.close();
	}
});

test('keeps an attached finished pane open even after 3 minutes', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {
		now: () => baseTime,
		databaseId: () => 'fixture-finished-attached'
	});
	try {
		seedFinishedRun(database, store);
		const closeIdle = vi.fn().mockResolvedValue(true);
		const tmux = { closeIdle } as unknown as TrackerTmuxAdapter;
		await closeFinishedTrackerSessions(
			store,
			{
				tmux,
				panes: [finishedPane({ attached: true })],
				node: 'daniel-primary-mbp',
				now: baseTime + 3 * minute
			},
			new AbortController().signal
		);
		expect(closeIdle).not.toHaveBeenCalled();
	} finally {
		database.close();
	}
});
