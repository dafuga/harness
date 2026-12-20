import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { verifyDeclinedHostTransfer } from '../../support/trackerDueLaunchFixture';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';

const signal = new AbortController().signal;
const noon = Date.parse('2026-11-25T12:00:00Z');
const itemId = 'live000001';
const declinedHostReason =
	'Tracker host declined the reserved launch (Antigravity sign-in or the requested model is unavailable on this host)';
const fallbackClaudeRung = { id: 'sonnet', cli: 'claude' as const, model: 'claude-sonnet-5-5' };
const geminiHydrogenPick = () => ({
	rung: { id: 'gemini', cli: 'gemini' as const, model: 'gemini-4-hydrogen' },
	kind: 'normal',
	reason: 'fixture'
});

function seed(runtime: TrackerNativeRuntimeService) {
	runtime.store.appendLocal({
		itemId,
		fields: {
			title: itemId,
			kind: 'task',
			status: 'open',
			project: 'harness',
			computer: primary,
			auto: 'live-token',
			launch_source: 'manual',
			launch_target: primary
		}
	});
}

test('declined launches retry with fallback model and move portable launches to alternate hosts', async () => {
	const database = new DatabaseSync(':memory:');
	const start = vi
		.fn<TrackerDispatchRunner['start']>()
		.mockResolvedValueOnce({ type: 'startup-failed', reason: declinedHostReason });
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now: () => noon,
		manualLaunch: true,
		dispatch: {
			policy: fixturePolicy(() => noon, {
				pickModel: geminiHydrogenPick,
				retryModel: () => fallbackClaudeRung
			}),
			runner: { start, observe: async () => undefined }
		}
	});
	try {
		seed(runtime);
		await runtime.scheduler!.tick(signal);
		expect(
			database.prepare('SELECT attempt, state, outcome, cli FROM runs ORDER BY id').all()
		).toEqual([
			{ attempt: 1, state: 'finished', outcome: 'rejected', cli: 'gemini' },
			{ attempt: 2, state: 'queued', outcome: null, cli: 'claude' }
		]);
	} finally {
		database.close();
	}
	await verifyDeclinedHostTransfer(noon, signal);
});
