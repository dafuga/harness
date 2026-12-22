import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DesignMatchView from '../../src/components/projects-sessions/hub-home/DesignMatchView.svelte';
import type { DesignMatchViewData } from '../../src/components/projects-sessions/hub-home/designMatch.types';

const data: DesignMatchViewData = {
	commit: 'abc1234',
	pixelPercent: 90,
	matchPercent: 92,
	differences: [
		{ id: 'a', what: 'Gap', part: 'Card', areaPercent: 3, box: [1, 2, 3, 4], state: 'open' },
		{
			id: 'b',
			what: 'Font',
			part: 'Card',
			areaPercent: 1,
			box: [5, 6, 7, 8],
			state: 'approved',
			approval: 'Approved by Sam'
		}
	]
};
const text = (body: string) => body.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');

test('states the match, what is left to decide and what was approved', () => {
	const { body } = render(DesignMatchView, { props: { data } });
	expect(text(body)).toContain('90% of the pixels match, 92% counting 1 approved difference.');
	expect(body).toContain('1 difference to decide');
	expect(body).toContain('Approved by Sam');
	expect(body).toContain('No picture yet');
	expect(body).not.toContain('Approve it');
});

test('offers only the decisions that have a callback', () => {
	const { body } = render(DesignMatchView, {
		props: { data, onApproveAll: () => {}, onComment: () => {} }
	});
	expect(body).toContain('Approve it');
	expect(body).toContain('leave a comment');
	expect(body).not.toContain('>Reject<');
	expect(body).not.toContain('Undo approval');
});
