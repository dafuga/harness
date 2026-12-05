import { DatabaseSync } from 'node:sqlite';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import {
	clearTrackerQuotaHold,
	observeTrackerExitQuota,
	trackerQuotaHold,
	trackerQuotaNotice
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderHolds';
import { recoverTrackerSession } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionRecovery';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	antigravityUsageRemaining,
	trackerQuotaRemaining
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQuotaReading';
import { withTempDir } from '../../support/temporary';

test('recognizes CLI exhaustion notices and ignores warnings and quoted text', () => {
	for (const [cli, line] of [
		['codex', '\u001b[31m■ You’ve hit your usage limit. Try again at 10:30 AM.'],
		['codex', '■ Workspace owner credits are depleted'],
		['codex', "■ You've hit your usage limit.\n  Continuing with credits automatically."],
		['claude', "  ⎿  You've hit your 5-hour limit · resets 10:40am"],
		['claude', '  ⎿  Credit balance is too low'],
		['gemini', 'Error: Gemini weekly quota exhausted']
	] as const)
		expect(trackerQuotaNotice(`before\n${line}\nafter`, cli)).not.toBeNull();
	for (const [cli, screen] of [
		['codex', 'const message = "You\'ve hit your usage limit";'],
		['claude', "⏺ You've hit your usage limit is the text the CLI prints."],
		['claude', 'Warning: less than 5% of your weekly limit remains. Using credits.'],
		['gemini', 'Error: The model is temporarily overloaded. Try again.'],
		['gemini', 'The CLI printed "Error: Gemini weekly quota exhausted"']
	] as const)
		expect(trackerQuotaNotice(screen, cli)).toBeNull();
});

test('autolaunch pause, resume and clear-quota are native commands', () => {
	expect(nativeTrackerArgs(['autolaunch', 'pause']).request).toEqual({
		method: 'POST',
		path: '/autolaunch/pause'
	});
	expect(nativeTrackerArgs(['autolaunch', 'resume']).request).toMatchObject({ method: 'POST' });
	expect(nativeTrackerArgs(['autolaunch', 'clear-quota', 'codex']).request).toEqual({
		method: 'POST',
		path: '/autolaunch/clear-quota',
		body: { provider: 'codex' }
	});
	expect(nativeTrackerArgs(['autolaunch', 'clear-quota', 'gemini']).request).toEqual({
		method: 'POST',
		path: '/autolaunch/clear-quota',
		body: { provider: 'gemini' }
	});
	expect(
		nativeTrackerArgs(['autolaunch', 'clear-quota', 'antigravity-claude-gpt']).request
	).toEqual({
		method: 'POST',
		path: '/autolaunch/clear-quota',
		body: { provider: 'antigravity-claude-gpt' }
	});
	expect(() => nativeTrackerArgs(['autolaunch', 'clear-quota'])).toThrow(
		'<codex|claude|gemini|antigravity-claude-gpt>'
	);
	expect(() => nativeTrackerArgs(['autolaunch', 'pause', 'now'])).toThrow('usage');
});

test('routing consumes only fresh private readings from the local quota publisher', () =>
	withTempDir('gemini-quota-pressure-', (directory) => {
		const now = Date.parse('2026-11-29T21:00:00Z');
		const file = join(directory, 'codex.json');
		writeFileSync(file, JSON.stringify([now, 24]), { mode: 0o600 });
		expect(trackerQuotaRemaining('codex', now, directory)).toBe(24);
		expect(trackerQuotaRemaining('claude', now, directory)).toBeNull();
		expect(trackerQuotaRemaining('codex', now + 600_000, directory)).toBeNull();
		chmodSync(file, 0o644);
		expect(trackerQuotaRemaining('codex', now, directory)).toBeNull();
		const group = 'Claude and GPT models';
		const weekly = `${group}\tWeekly Limit Remaining\t79.50%\t`;
		const session = `${group}\tFive Hour Limit Remaining\t19%\t`;
		const quota = (...rows: string[]) =>
			JSON.stringify({ status: 'SUCCESS', response: rows.join('\n') });
		expect(
			antigravityUsageRemaining(
				quota(weekly, session, 'Gemini Models\tWeekly Limit Remaining\t0%'),
				group
			)
		).toBe(19);
		expect(antigravityUsageRemaining(quota(weekly, session.replace('19%', '0%')), group)).toBe(0);
		expect(
			antigravityUsageRemaining(quota(weekly, session.replace('19%', 'disabled')), group)
		).toBe(0);
		expect(antigravityUsageRemaining(quota(weekly), group)).toBeNull();
		expect(antigravityUsageRemaining(quota(weekly, session, session), group)).toBeNull();
	}));

test('a headless Gemini exit holds Gemini once even after its pane disappears', () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {});
	try {
		const repository = new TrackerDispatchRepository(store);
		const itemId = 'gemini0001';
		const now = Date.parse('2026-11-29T21:00:00Z');
		store.appendLocal({ itemId, fields: { title: 'MOCK Gemini quota', status: 'in_progress' } });
		database
			.prepare(
				`INSERT INTO runs (id, item_id, cli, model, rung, state, attempt, queued_at, auto_token)
			VALUES (1, ?, 'gemini', 'gemini-4-hydrogen', 'gemini-4-hydrogen', 'running', 1, ?, 'mock')`
			)
			.run(itemId, now);
		const { runs } = repository.readSnapshot(itemId);
		const observation = {
			runs,
			now,
			sessions: [
				{
					itemId,
					key: JSON.stringify([itemId, 'mock', 1]),
					id: 'gemini-run',
					state: 'exited' as const,
					startedAt: now,
					exitCode: 1,
					diagnostic: 'Error: Gemini weekly quota exhausted'
				}
			]
		};
		observeTrackerExitQuota(store, observation);
		expect(trackerQuotaHold(store, 'gemini')).toBe(new Date(now).toISOString());
		expect(trackerQuotaHold(store, 'claude')).toBeNull();
		clearTrackerQuotaHold(store, 'gemini');
		observeTrackerExitQuota(store, observation);
		expect(trackerQuotaHold(store, 'gemini')).toBeNull();
		observeTrackerExitQuota(store, {
			...observation,
			runs: runs.map((run) => ({ ...run, model: 'antigravity-claude-sonnet-5-5' }))
		});
		expect(trackerQuotaHold(store, 'antigravity-claude-gpt')).toBe(new Date(now).toISOString());
		expect(trackerQuotaHold(store, 'gemini')).toBeNull();
		expect(trackerQuotaHold(store, 'claude')).toBeNull();
	} finally {
		database.close();
	}
});

test('a quota hold does not use up watchdog relaunch attempts', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {});
	database.exec(trackerRunSchema);
	try {
		store.appendLocal({
			itemId: 'held000001',
			fields: { title: 'Held work', kind: 'task', status: 'in_progress' }
		});
		database
			.prepare(
				`INSERT INTO runs (id, item_id, cli, model, rung, state, attempt, queued_at, auto_token)
				VALUES (1, 'held000001', 'claude', 'claude-sonnet-5-5', 'sonnet', 'finished', 1, 1, 't')`
			)
			.run();
		store.writeMeta({ autolaunch_quota_claude: '2026-11-25T12:00:00Z' });
		const item = new TrackerItemReadRepository(database).getStored('held000001');
		const launch = vi.fn().mockResolvedValue({
			status: 'held',
			reason: 'claude quota exhausted on daniel-primary-mbp'
		});
		for (const now of [1_000_000, 90_000_000])
			await expect(recoverTrackerSession(store, { item, launch, now })).resolves.toBe(
				'Tracker relaunch is waiting: claude quota exhausted on daniel-primary-mbp.'
			);
		store.appendLocal({
			itemId: item.id,
			fields: { model: 'sol:medium', explicit_model: 'sol:medium' }
		});
		const current = new TrackerItemReadRepository(database).getStored(item.id);
		launch.mockResolvedValueOnce({ status: 'requested' });
		await expect(
			recoverTrackerSession(store, { item: current, launch, now: 91_000_000 })
		).resolves.toContain('requested relaunch 1/3');
	} finally {
		database.close();
	}
});
