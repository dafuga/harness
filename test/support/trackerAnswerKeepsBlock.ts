import { expect } from 'vitest';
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
