import { describe, expect, it } from 'vitest';
import {
	blockedCallout,
	projectOverviewSnapshot
} from '../../src/lib/projects-sessions/project-overview/projectOverviewSnapshot';
import type { IncludedTrackerItem } from '../../src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

const NOW = Date.parse('2026-11-30T16:30:00.000Z');
const liveFalse = () => false;

function blockedItem(overrides: Partial<IncludedTrackerItem> = {}): IncludedTrackerItem {
	return {
		id: 'blk001',
		title: 'Blocked task',
		agent: 'harness',
		status: 'blocked',
		updated_at: '2026-11-30T16:00:00.000Z',
		needs_daniel: true,
		resolved: false,
		blocked_reason: 'Needs Daniel to pick a date',
		...overrides
	};
}

function readyCard(row: IncludedTrackerItem) {
	const snapshot = projectOverviewSnapshot({ items: [row], runs: [], machines: [] }, NOW);
	if (snapshot.status !== 'ready') throw new Error('expected ready snapshot');
	return snapshot.projects[0];
}

describe('blockedCallout and projectOverviewSnapshot blocked split', () => {
	it('excludes blocked items answered after the block from Daniel Blocked', () => {
		const row = blockedItem({
			answeredAt: '2026-11-30T16:00:00.000Z',
			notes_log: [{ at: '2026-11-30T15:00:00.000Z', text: 'blocked: pick approach' }]
		});
		expect(blockedCallout([row], liveFalse, NOW)).toBeNull();
		const card = readyCard(row);
		expect(card?.state).toBe('quiet');
		expect(card?.blocked).toBeNull();
	});

	it('excludes blocked items waiting on another item ID as waiting on work', () => {
		const row = blockedItem({
			blocked_reason: 'Waiting on y89s7w before rolling out'
		});
		expect(blockedCallout([row], liveFalse, NOW)).toBeNull();
		const card = readyCard(row);
		expect(card?.state).toBe('quiet');
		expect(card?.blocked).toBeNull();
	});

	it('puts a blocked item with an open structured ask in Needs you', () => {
		const row = blockedItem({
			question: 'Ship today or wait for Monday?',
			options: [
				{ label: 'Ship today', effect: 'Deploys now.', recommended: true },
				{ label: 'Wait', effect: 'Holds until Monday.' }
			]
		});
		const card = readyCard(row);
		expect(card?.state).toBe('needs-you');
		expect(card?.attention?.text).toBe('Ship today or wait for Monday?');
	});

	it('shows an unanswered Daniel-blocked item and hides parked items until parkedUntil', () => {
		const activeBlock = blockedItem();
		expect(blockedCallout([activeBlock], liveFalse, NOW)?.text).toBe('Needs Daniel to pick a date');
		const parked = blockedItem({ parkedUntil: '2026-12-05T08:00:00.000Z' });
		expect(blockedCallout([parked], liveFalse, NOW)).toBeNull();
		const afterPark = Date.parse('2026-12-05T09:00:00.000Z');
		expect(blockedCallout([parked], liveFalse, afterPark)?.text).toBe(
			'Needs Daniel to pick a date'
		);
	});
});
