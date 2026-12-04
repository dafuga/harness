import { DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import {
	isCodexRateLimitExhausted,
	observeCodexRateLimits,
	readCodexRateLimits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCodexRateLimits';
import { trackerContextHandoffs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import { trackerHandoffHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHandoffHold';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerProviderHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderHolds';
import { writeTrackerProviderPreference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderPreference';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { withTempDir } from '../../support/temporary';

const now = Date.parse('2026-12-01T12:00:00Z');
const resetsAtSec = Math.floor(Date.parse('2026-12-07T10:00:00Z') / 1000);
const resetsAtIso = new Date(resetsAtSec * 1000).toISOString();

function memoryStore() {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', { now: () => now });
	database.exec(trackerRunSchema);
	return store;
}

test('reads Codex rate_limits from session logs and local API cache, never masking 100%', async () => {
	await withTempDir('codex-rate-limits', async (dir) => {
		const quotaDir = join(dir, 'quota');
		const logDir = join(dir, 'sessions', '2026', '12', '01');
		mkdirSync(quotaDir, { recursive: true });
		mkdirSync(logDir, { recursive: true });

		const cacheFile = join(quotaDir, 'codex-rate-limits.json');
		writeFileSync(
			cacheFile,
			JSON.stringify({
				at: now - 60_000,
				usedPercent: 98,
				creditsBalance: '21601.4644',
				resetsAt: resetsAtIso
			})
		);
		chmodSync(cacheFile, 0o600);

		const rollout = join(
			logDir,
			'rollout-2026-12-01T11-59-00-11111111-2222-3333-4444-555555555555.jsonl'
		);
		writeFileSync(
			rollout,
			JSON.stringify({
				timestamp: new Date(now - 10_000).toISOString(),
				type: 'event_msg',
				payload: {
					type: 'token_count',
					rate_limits: {
						primary: { used_percent: 100, window_minutes: 10080, resets_at: resetsAtSec },
						secondary: null,
						credits: { has_credits: true, unlimited: false, balance: '21594.3483' }
					}
				}
			}) + '\n'
		);

		const reading = await readCodexRateLimits({
			now,
			quotaDir,
			logRoots: [join(dir, 'sessions')]
		});
		expect(reading).toMatchObject({
			usedPercent: 100,
			creditsBalance: '21594.3483',
			resetsAt: resetsAtIso,
			source: 'log'
		});
	});
});

test('alerts CoS at 95% Codex usage and on any credit balance drop', () => {
	const store = memoryStore();
	observeCodexRateLimits(
		store,
		{
			at: now,
			usedPercent: 94,
			creditsBalance: '21601.4644',
			resetsAt: resetsAtIso,
			source: 'api'
		},
		now
	);
	expect(readWatchdogAlerts(store)).toEqual({});

	observeCodexRateLimits(
		store,
		{
			at: now,
			usedPercent: 95,
			creditsBalance: '21601.4644',
			resetsAt: resetsAtIso,
			source: 'api'
		},
		now + 1000
	);
	const alerts95 = readWatchdogAlerts(store);
	expect(alerts95['codex:quota-95']).toMatchObject({
		kind: 'codex-quota-95',
		reason: expect.stringContaining('95%')
	});
	expect(alerts95['codex:credits-drop']).toBeUndefined();

	observeCodexRateLimits(
		store,
		{
			at: now + 2000,
			usedPercent: 100,
			creditsBalance: '21594.3483',
			resetsAt: resetsAtIso,
			source: 'log'
		},
		now + 2000
	);
	const alertsDrop = readWatchdogAlerts(store);
	expect(alertsDrop['codex:credits-drop']).toMatchObject({
		kind: 'codex-credits-drop',
		reason: expect.stringContaining('21601.4644 -> 21594.3483')
	});
	expect(isCodexRateLimitExhausted(store, now + 2000)).toBe(true);
	expect(trackerProviderHold(store, 'codex', now + 2000)).toContain('codex quota exhausted');
});

function seedRunningCodex(store: TrackerPersistenceService) {
	store.appendLocal({
		itemId: 'itemcodex1',
		fields: { title: 'Active Codex task', status: 'in_progress', auto: 'tok-1' }
	});
	store.database
		.prepare(
			`INSERT INTO runs (id, item_id, cli, model, rung, effort, state, attempt, queued_at, started_at, auto_token, tmux, session_id)
			VALUES (1, 'itemcodex1', 'codex', 'gpt-6.2-sol', 'sol', 'medium', 'running', 1, ?, ?, 'tok-1', 'auto-itemco-r1', ?)`
		)
		.run(now - 60_000, now - 60_000, 'a'.repeat(64));
	writeTrackerProviderPreference(store, {
		provider: 'gemini',
		until: '2026-12-03T10:39:00.000Z',
		set_at: now - 5000,
		since: now - 5000
	});
	observeCodexRateLimits(
		store,
		{ at: now, usedPercent: 100, creditsBalance: '21594.0', resetsAt: resetsAtIso, source: 'log' },
		now
	);
	return {
		key: 'runner:auto-itemco-r1:0.0',
		name: 'auto-itemco-r1',
		live: true,
		ready: true,
		readable: true,
		attached: false,
		runnerSocket: true,
		currentCommand: 'codex',
		x: 2,
		y: 2,
		createdAt: now - 60_000,
		activity: now - 5_000,
		contextTokens: 20_000,
		screen: 'working\n\n› \n\n80% context left'
	};
}

test('at 100% Codex usage, tells running Codex session to checkpoint+stop and relaunches on Gemini', async () => {
	const store = memoryStore();
	const pane = seedRunningCodex(store);
	const nudge = vi.fn(async (_input: { message: string }) => true);
	const close = vi.fn(async () => true);
	const handled = await trackerContextHandoffs(
		store,
		{ scan: async () => [], nudge, send: async () => true, close },
		{
			host: store.node,
			now,
			panes: [pane],
			items: [{ id: 'itemcodex1', status: 'in_progress', title: 'Active Codex task' }],
			runs: [
				{
					id: 1,
					itemId: 'itemcodex1',
					cli: 'codex',
					state: 'running',
					tmux: 'auto-itemco-r1',
					startedAt: now - 60_000
				}
			],
			canRelaunch: true
		},
		new AbortController().signal
	);
	expect(handled.has(pane.key)).toBe(true);
	expect(nudge).toHaveBeenCalledOnce();
	expect(nudge.mock.calls[0]?.[0].message).toContain('Codex quota reached 100%');
	expect(nudge.mock.calls[0]?.[0].message).toContain('do not spend credits');
	expect(
		trackerHandoffHold(store, {
			item: { title: 'Active Codex task' },
			run: { cli: 'codex', model: 'gpt-6.2-sol' },
			now
		})
	).toBeNull();
});
