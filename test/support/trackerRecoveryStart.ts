import type { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { managedTrackerItemRequest } from './trackerManagedProcessFixture';
import { seedTask } from './trackerRecoveryAssertions';
import type { StartAndDropSteps } from './trackerRecoveryStart.types';

export const recoveryItemId = 'recovr1234';

export async function startAndDrop(
	runtime: TrackerNativeRuntimeService,
	database: DatabaseSync,
	{ dispatch, tmux, restart, booted }: StartAndDropSteps
) {
	const id = recoveryItemId;
	seedTask(runtime, Date.now(), id);
	for (let index = 0; index < 12; index++)
		runtime.store.appendLocal({ itemId: id, fields: { 'note+': 'Progress note ' + index } });
	expect((await managedTrackerItemRequest(runtime, id, 'launch')).ok).toBe(true);
	// The first tick fetches the fixture's remote default and starts a real tmux worker.
	await expect
		.poll(
			async () => {
				await dispatch();
				return database.prepare('SELECT state FROM runs WHERE id = 1').get();
			},
			{ timeout: 5000 }
		)
		.toMatchObject({ state: 'running' });
	const pane = () =>
		tmux('display-message', '-p', '-t', 'auto-recovr-r1:', '#{pid} #{pane_pid} #{pane_dead}');
	const before = pane();
	expect(before.trim()).toMatch(/^\d+ \d+ 0$/);
	restart();
	await dispatch();
	expect(pane()).toBe(before);
	expect(database.prepare('SELECT state FROM runs WHERE id = 1').get()).toEqual({
		state: 'running'
	});
	expect((await managedTrackerItemRequest(runtime, id, 'start')).ok).toBe(true);
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			schedule_off: 1,
			schedule_hold_reason: 'Automatic launch paused by operator',
			model: 'gpt-6.2-sol:low'
		}
	});
	await booted();
	tmux('kill-session', '-t', '=auto-recovr-r1');
	restart();
	await dispatch();
	expect(
		database.prepare('SELECT state,outcome,failure_reason FROM runs WHERE id = 1').get()
	).toEqual({
		state: 'finished',
		outcome: 'abandoned',
		failure_reason: 'Managed tmux session disappeared'
	});
}
