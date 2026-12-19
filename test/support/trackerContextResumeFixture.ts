import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import { trackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerContextHandoffs } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import {
	readWatchdogAlerts,
	watchdogSnapshot
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerWatchdogPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import type { WatchdogPane } from '../../src/services/projects-sessions/WatchdogPaneService.types';

export const resumeItem = 'abc123def4';
export const resumeHost = 'harbor-mbp-2';
export const resumeStart = 1_800_000_000_000;
const minute = 60_000;
const signal = new AbortController().signal;
const rule = '─'.repeat(40);
export const idleScreen = `done\n${rule}\n❯ \n${rule}\n  ⏵⏵ bypass permissions on (shift+tab to cycle)`;

/** A mock managed Claude pane, idle at its composer just under the hand-off limit. */
export const resumePane: WatchdogPane = {
	name: 'auto-abc123-r1',
	key: 'fixture:1',
	activity: resumeStart,
	createdAt: resumeStart,
	x: 2,
	y: 2,
	live: true,
	runnerSocket: true,
	ready: true,
	readable: true,
	attached: false,
	currentCommand: 'claude',
	cwd: '/state/attempts/f00d/worktree',
	screen: idleScreen,
	model: 'claude-opus-5-5',
	contextTokens: 140_000
};

export function resumeSession() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const clock = { now: resumeStart };
	const store = new TrackerPersistenceService(database, resumeHost, { now: () => clock.now });
	store.appendLocal({
		itemId: resumeItem,
		fields: { status: 'in_progress', title: 'Long session', kind: 'task' }
	});
	database.exec(trackerRunSchema);
	database
		.prepare(
			`INSERT INTO runs (id, item_id, model, rung, cli, state, queued_at, started_at, tmux, session_id)
			VALUES (1, ?, 'claude-opus-5-5', 'opus', 'claude', 'running', ?, ?, ?, ?)`
		)
		.run(resumeItem, resumeStart, resumeStart, resumePane.name, 'a'.repeat(64));
	const items = new TrackerItemReadRepository(database);
	const nudge = vi.fn(async (input: { message: string }) => Boolean(input));
	const close = vi.fn(async (input: { stillComplete: () => boolean }) => input.stillComplete());
	const driver = { ...trackerWatchdogPort({ transcriptRoots: [] }, resumeHost), nudge, close };
	return {
		store,
		nudge,
		close,
		typed: () => nudge.mock.calls.map(([input]) => input.message),
		notes: () => items.getStored(resumeItem).notes_log.map(({ text }) => text),
		alert: () => readWatchdogAlerts(store)[`${resumeItem}:context`]?.reason,
		set(fields: Record<string, string>) {
			store.appendLocal({ itemId: resumeItem, fields });
		},
		handOff(minutes: number) {
			clock.now = resumeStart + minutes * minute;
			store.appendLocal({
				itemId: resumeItem,
				fields: {
					'note+': `stopped: watchdog context handoff; resume from: worktree w, note ${minutes}`
				}
			});
		},
		async scan(minutes: number, pane: Partial<WatchdogPane> = {}) {
			clock.now = resumeStart + minutes * minute;
			const snapshot = watchdogSnapshot(
				store,
				[items.getStored(resumeItem)],
				[{ ...resumePane, ...pane }],
				clock.now
			);
			return trackerContextHandoffs(store, driver, { ...snapshot, canRelaunch: true }, signal);
		}
	};
}
