import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NeedsReviewBox from '../../../src/components/projects-sessions/hub-home/NeedsReviewBox.svelte';

const match = {
	targetPercent: 95,
	maxRounds: 3,
	status: 'max-rounds-reached' as const,
	finalMatchPercent: 91,
	totalElapsedMs: 1000,
	manualLandCommand: 'harness land',
	prNumber: 12,
	parts: [{ id: 'a', label: 'Task card', matchPercent: 78, differences: 1 }],
	rounds: [{ round: 1, matchPercent: 71, elapsedMs: 1, targetPercent: 95, targetMet: false }]
};

test('shows the miss, each part and each round, with no buttons it cannot run', () => {
	const { body } = render(NeedsReviewBox, { props: { match } });
	const text = body.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
	expect(body).toContain('1 part under');
	expect(text).toContain('78% of 95% · 1 difference to decide');
	expect(body).toContain('Round 1');
	expect(body).toContain('harness land');
	expect(body).not.toContain('Rebuild');
});

test('offers each action that has a callback', () => {
	const { body } = render(NeedsReviewBox, {
		props: { match, onLand: () => {}, onAccept: () => {}, onRebuild: () => {} }
	});
	for (const label of ['Land anyway', 'Accept tolerance', 'Rebuild']) expect(body).toContain(label);
});
