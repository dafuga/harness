import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import type { TrackerWatchdogLaunch } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealth.types';
import type { TrackerItemValue } from '../../src/utils/projects-sessions/normalizeTrackerItemFields.types';

export const minute = 60_000;
export const host = 'harbor-mbp-2';
export const itemId = 'abc123def4';
export const start = 1_800_000_000_000;

/** One in-progress item on an isolated in-memory tracker with a settable clock. */
export function handFixture(fields: Record<string, TrackerItemValue> = {}) {
	const database = new DatabaseSync(':memory:');
	let at = start;
	const store = new TrackerPersistenceService(database, host, { now: () => at });
	new TrackerDispatchRepository(store);
	const items = new TrackerItemReadRepository(database, () => at);
	store.appendLocal({
		itemId,
		fields: {
			title: 'Hand owned work',
			status: 'in_progress',
			kind: 'task',
			computer: host,
			notes: 'A short brief',
			...fields
		}
	});
	const launch = vi.fn<TrackerWatchdogLaunch>(async () => ({
		status: 'requested' as const,
		intent: { token: 'fixture-token', source: 'recovery' as const, target: null }
	}));
	const issues = () => readTrackerSessionHealth(store, items.list(), { panes: [], now: at });
	return {
		database,
		store,
		items,
		launch,
		issues,
		now: () => at,
		/** Move the clock to this many minutes after the start. */
		at(minutes: number) {
			at = start + minutes * minute;
		},
		note(text: string, extra: Record<string, TrackerItemValue> = {}) {
			store.appendLocal({ itemId, fields: { 'note+': text, ...extra } });
		},
		tick() {
			const rows = items.list();
			return applyTrackerSessionHealth(store, issues(), { now: at, items: rows, launch }, signal);
		},
		status: () => items.getStored(itemId).status
	};
}

/** A finished, failed managed run on this computer. */
export function seedFinishedRun(
	fixture: ReturnType<typeof handFixture>,
	{
		model = 'claude-sonnet-5-6',
		cli = 'claude',
		rung = 'sonnet',
		effort = 'medium',
		begun = start,
		ended = start + minute,
		failureReason = null as string | null
	} = {}
) {
	fixture.database
		.prepare(
			`INSERT INTO runs (item_id, tmux, cli, rung, model, effort, state, outcome, failure_reason, queued_at, started_at, ended_at, auto_token, attempt)
			VALUES (?, 'auto-abc123-r1', ?, ?, ?, ?, 'finished', 'failed', ?, ?, ?, ?, 'old', 1)`
		)
		.run(itemId, cli, rung, model, effort, failureReason, begun, begun, ended);
}

const signal = new AbortController().signal;
