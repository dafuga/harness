import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerContextHandoffs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import {
	readWatchdogAlerts,
	watchdogSnapshot
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { sampleTrackerContexts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogContext';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { withTempDir } from '../../support/temporary';

const itemId = 'abc123def4';
const host = 'harbor-mbp-2';
const start = 1_800_000_000_000;
const minute = 60_000;
const signal = new AbortController().signal;
const rule = '─'.repeat(40);
const idleScreen = `done\n${rule}\n❯ \n${rule}\n  ⏵⏵ bypass permissions on (shift+tab to cycle)`;
const idle: WatchdogPane = {
	name: 'abc123-worker',
	key: 'fixture:1',
	activity: start,
	createdAt: start,
	x: 2,
	y: 2,
	live: true,
	runnerSocket: false,
	ready: true,
	readable: true,
	attached: false,
	currentCommand: 'claude',
	screen: idleScreen,
	model: 'claude-opus-5-5',
	contextTokens: 160_000
};

function watch(sent = true, fields: Record<string, string> = {}) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, host, { now: () => start });
	store.appendLocal({
		itemId,
		fields: { status: 'in_progress', title: 'Long session', kind: 'task', ...fields }
	});
	const items = new TrackerItemReadRepository(database);
	const nudge = vi.fn(async (input: { message: string }) => Boolean(input) && sent);
	const close = vi.fn(async (input: { stillComplete: () => boolean }) => input.stillComplete());
	const driver = { ...trackerWatchdogPort({ transcriptRoots: [] }, host), nudge, close };
	let currentPane = idle;
	database.exec(trackerRunSchema);
	return {
		nudge,
		close,
		setLimit(context_limit: number | null) {
			store.appendLocal({ itemId, fields: { context_limit } });
		},
		seedRunningAttempt() {
			currentPane = { ...idle, runnerSocket: true, name: 'auto-abc123-r1' };
			database
				.prepare(
					`
				INSERT INTO runs (id, item_id, model, rung, cli, state, queued_at, started_at, tmux, session_id)
				VALUES (1, ?, 'claude-opus-5-5', 'opus', 'claude', 'running', ?, ?, ?, ?)
			`
				)
				.run(itemId, start, start, currentPane.name, 'a'.repeat(64));
		},
		alert: () => readWatchdogAlerts(store)[`${itemId}:context`]?.reason,
		notes: () => items.getStored(itemId).notes_log.map(({ text }) => text),
		async scan(minutes: number, pane: Partial<WatchdogPane> = {}) {
			const now = start + minutes * minute;
			const snapshot = watchdogSnapshot(
				store,
				[items.getStored(itemId)],
				[{ ...currentPane, ...pane }],
				now
			);
			await trackerContextHandoffs(store, driver, { ...snapshot, canRelaunch: true }, signal);
		}
	};
}

test('types /compact into an idle Claude pane and raises no alert', async () => {
	const session = watch();
	await session.scan(5, { contextTokens: 149_999 });
	expect(session.nudge).not.toHaveBeenCalled();
	await session.scan(5, { contextTokens: 150_000 });
	expect(session.nudge).toHaveBeenCalledOnce();
	expect(session.nudge.mock.calls[0][0]).toMatchObject({ cli: 'claude', message: '/compact' });
	expect(session.notes().join('\n')).toContain('watchdog typed /compact');
	await session.scan(6);
	await session.scan(15, { contextTokens: 12_000 });
	expect(session.nudge).toHaveBeenCalledOnce();
	expect(session.alert()).toBeUndefined();
});

for (const [state, pane] of [
	['running a tool', { screen: idleScreen.replace('(shift+tab to cycle)', '· esc to interrupt') }],
	['holding a typed draft', { screen: idleScreen.replace('❯ ', '❯ half a thought'), x: 16 }],
	['attached', { attached: true }],
	['quiet for only a moment', { activity: start + 5 * minute - 10_000 }]
] as const)
	test(`never types into a Claude pane that is ${state}, and does not alert`, async () => {
		const session = watch();
		await session.scan(5, pane);
		expect(session.nudge).not.toHaveBeenCalled();
		expect(session.alert()).toBeUndefined();
	});

test('alerts Chief of Staff only after two tries leave the session over the limit', async () => {
	const session = watch(false);
	await session.scan(5);
	await session.scan(16);
	expect(session.nudge).toHaveBeenCalledTimes(2);
	expect(session.alert()).toBeUndefined();
	await session.scan(27);
	expect(session.nudge).toHaveBeenCalledTimes(2);
	expect(session.alert()).toContain('typed /compact twice');
	await session.scan(28, { contextTokens: undefined });
	expect(session.alert()).toContain('typed /compact twice');
	await session.scan(38, { contextTokens: 20_000 });
	expect(session.alert()).toBeUndefined();
});

test('tries from an earlier time over the limit are forgotten', async () => {
	const session = watch();
	await session.scan(5);
	await session.scan(16);
	await session.scan(60);
	expect(session.nudge).toHaveBeenCalledTimes(3);
	expect(session.alert()).toBeUndefined();
});

test('a running Claude attempt picks up the stored override and enforces both thresholds', async () => {
	const session = watch();
	session.seedRunningAttempt();
	session.setLimit(200_000);
	await session.scan(11, { contextTokens: 199_999 });
	expect(session.nudge).not.toHaveBeenCalled();
	await session.scan(12, { contextTokens: 200_000 });
	expect(session.nudge).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			cli: 'claude',
			message: expect.stringContaining('Save a short checkpoint')
		}),
		signal
	);
	expect(session.alert()).toContain('200,000 active context token limit');
	await session.scan(13, { contextTokens: 219_999 });
	expect(session.close).not.toHaveBeenCalled();
	await session.scan(14, { contextTokens: 220_000, attached: true });
	expect(session.close).not.toHaveBeenCalled();
	await session.scan(15, { contextTokens: 220_000 });
	expect(session.close).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ cli: 'claude', force: true, attempt: 'a'.repeat(64) }),
		signal
	);
	expect(session.alert()).toContain('Hard-stopped session at 220,000 tokens');
});

test('clearing the override restores the default on the next scan', async () => {
	const session = watch();
	session.seedRunningAttempt();
	session.setLimit(200_000);
	await session.scan(11);
	expect(session.nudge).not.toHaveBeenCalled();
	session.setLimit(null);
	await session.scan(12);
	expect(session.nudge.mock.calls[0][0]).toMatchObject({ cli: 'claude', message: '/compact' });
	await session.scan(13, { contextTokens: 169_999 });
	expect(session.close).not.toHaveBeenCalled();
	await session.scan(14, { contextTokens: 170_000 });
	expect(session.close).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ cli: 'claude', force: true }),
		signal
	);
});

test('leaves the Chief of Staff pane alone even above the hard cap', async () => {
	const session = watch();
	session.setLimit(200_000);
	await session.scan(11, { name: 'cos', contextTokens: 250_000 });
	expect(session.nudge).not.toHaveBeenCalled();
	expect(session.close).not.toHaveBeenCalled();
	expect(session.alert()).toBeUndefined();
});

test('a compaction is read as the new context size before Claude replies again', () =>
	withTempDir('hnt-compact-', async (root) => {
		const cwd = join(root, 'work');
		mkdirSync(cwd);
		const timestamp = new Date(start).toISOString();
		const rows = [
			{ cwd, timestamp, type: 'user' },
			{ type: 'assistant', message: { usage: { input_tokens: 180_000 } } },
			{
				type: 'system',
				subtype: 'compact_boundary',
				compactMetadata: { trigger: 'manual', preTokens: 180_000, postTokens: 12_091 }
			},
			{ type: 'user', isCompactSummary: true }
		];
		const file = join(root, '00000000-0000-0000-0000-000000000000.jsonl');
		writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
		utimesSync(file, new Date(start), new Date(start));
		const pane = { ...idle, cwd, contextTokens: undefined };
		expect(await sampleTrackerContexts([pane], [root], signal)).toMatchObject([
			{ contextTokens: 12_091 }
		]);
	}));

test('uses the item context limit instead of the 150k default', async () => {
	const session = watch(true, { context_limit: '200000' });
	await session.scan(5);
	expect(session.nudge).not.toHaveBeenCalled();
	expect(session.alert()).toBeUndefined();
	await session.scan(10, { contextTokens: 201_000 });
	expect(session.alert()).toContain('200,000 active context token limit');
	const defaults = watch();
	await defaults.scan(5, { contextTokens: 149_000 });
	expect(defaults.nudge).not.toHaveBeenCalled();
	await defaults.scan(10, { contextTokens: 151_000 });
	expect(defaults.nudge).toHaveBeenCalledOnce();
});
