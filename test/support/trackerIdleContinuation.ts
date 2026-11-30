import { expect } from 'vitest';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { composer } from './trackerSlotFixture';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

export async function verifyIdleContinuation(hub: TrackerSlotFixture) {
	const id = 'quiet00001';
	const pane = 'auto-quiet0-r1';
	hub.queue(id);
	await hub.advance(0);
	await hub.request(`/items/${id}/start`);
	for (const attempt of [1, 2]) {
		hub.screen(pane, composer());
		await hub.advance(11 * 60_000);
		expect.soft(hub.runtime.watchdog!.alerts()).toEqual([]);
		expect.soft(hub.tmuxInput().match(/Continue the current task/g)).toHaveLength(attempt);
		expect
			.soft(hub.database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all(id))
			.toContainEqual({
				text: `watchdog nudge ${attempt}/2 sent to ${pane} on daniel-primary-mbp`
			});
	}
	hub.screen(pane, composer());
	await hub.advance(11 * 60_000);
	expect(hub.runtime.watchdog!.alerts()).toContainEqual(
		expect.objectContaining({ kind: 'idle', item_id: id, session: pane })
	);
	expect(hub.tmuxInput().match(/Continue the current task/g)).toHaveLength(2);
	expect(hub.runs(id)).toEqual([{ state: 'running', outcome: null }]);
	expect(hub.panes()).toContain(pane);
	await verifyDeployPane(hub);
}

async function verifyDeployPane(hub: TrackerSlotFixture) {
	const id = 'deployment';
	const pane = 'auto-deploy-r2';
	hub.queue(id);
	await hub.request('/items/quiet00001/done');
	await hub.advance(5_000);
	await hub.request(`/items/${id}/start`);
	const input = hub.tmuxInput();
	hub.runtime.store.appendLocal({
		itemId: id,
		fields: {
			confirm: 'deploy',
			options: JSON.stringify([{ label: 'Deploy', effect: 'Deploy the synthetic item' }]),
			answer: 'Approved',
			answered_at: new Date(hub.now()).toISOString(),
			resolved: 1,
			needs_daniel: 0
		}
	});
	expect(new TrackerItemReadRepository(hub.database).getStored(id).confirm).toBe('deploy');
	hub.screen(pane, composer());
	await hub.advance(20 * 60_000);
	expect(hub.tmuxInput()).toBe(input);
	expect(
		hub.runtime
			.watchdog!.alerts()
			.filter(({ item_id, session }) => item_id === id || session === 'deploy-abc123')
	).toEqual([]);
	expect(hub.panes()).toContain(pane);
}
