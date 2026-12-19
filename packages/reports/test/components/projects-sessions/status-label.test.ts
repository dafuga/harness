import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ProjectOverviewState from '../../../src/components/projects-sessions/project-overview/ProjectOverviewState.svelte';
import { statusLabel } from '../../../src/components/projects-sessions/project-overview/projectOverviewPresentation';
import { planLabels } from '../../../src/components/projects-sessions/hub-home/hubHomePresentation';

test.each([
	['needs-you', 'Needs you'],
	['blocked', 'Blocked'],
	['active', 'Active'],
	['quiet', 'Quiet'],
	['done', 'Done']
] as const)('project %s has a readable label independent of colour', (state, label) => {
	const { body } = render(ProjectOverviewState, { props: { state } });
	expect(body).toContain(`data-state="${state}"`);
	expect(body.replace(/<[^>]*>/g, '').trim()).toBe(label);
});

test('item and plan states keep their own vocabulary across the shared label boundary', () => {
	expect((['open', 'in_progress', 'blocked', 'done'] as const).map(statusLabel)).toEqual([
		'Open',
		'In progress',
		'Blocked',
		'Done'
	]);
	expect(planLabels).toEqual({
		draft: 'Draft',
		'in-review': 'In review',
		approved: 'Approved',
		'in-progress': 'In progress',
		done: 'Done'
	});
});
