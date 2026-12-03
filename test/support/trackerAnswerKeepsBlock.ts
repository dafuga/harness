import { expect } from 'vitest';
import { composer } from './trackerSlotFixture';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

/** Record an answer that must hold the block through thirty minutes of watchdog polls. */
export async function verifyAnswerKeepsBlock(
	hub: TrackerSlotFixture,
	id: string,
	body: { answer: string; keep_blocked?: boolean }
) {
	const runs = hub.runs(id);
	await hub.request(`/items/${id}/answer`, body);
	for (let poll = 0; poll < 15; poll++) await hub.advance(2 * 60_000);
	expect(hub.item(id).status).toBe('blocked');
	expect(hub.runs(id)).toEqual(runs);
}

/** An answer after the run closed reaches the retained pane and restarts its run. */
export async function verifyAnsweredPaneRetained(hub: TrackerSlotFixture, question: string) {
	const id = 'resumetest';
	hub.queue(id);
	await hub.advance(5_000);
	const name = hub.panes().find((pane) => pane.startsWith('auto-resume-'))!;
	expect(name).toBeDefined();
	await hub.request(`/items/${id}/start`);
	await hub.request(`/items/${id}/block`, { reason: question });
	hub.screen(name, composer());
	await hub.advance(5_000);
	expect(hub.runs(id)).toEqual([{ state: 'finished', outcome: 'blocked' }]);
	await hub.request(`/items/${id}/flag`, { question });
	await hub.request(`/items/${id}/answer`, { answer: 'Use the first region' }, 'Chief of Staff');
	await hub.advance(60_000);
	expect(hub.panes()).toContain(name);
	expect(hub.runs(id)).toEqual([{ state: 'running', outcome: null }]);
	expect(hub.tmuxInput()).toContain(`Tracker answer for item ${id}`);
	await hub.request(`/items/${id}/done`);
	await hub.advance(60_000);
}
