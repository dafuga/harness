import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusLabel from '../../../src/components/projects-sessions/hub-home/StatusLabel.svelte';
import ProjectOverviewState from '../../../src/components/projects-sessions/project-overview/ProjectOverviewState.svelte';
import { statusLabel } from '../../../src/components/projects-sessions/project-overview/projectOverviewPresentation';
import { planLabels } from '../../../src/components/projects-sessions/hub-home/hubHomePresentation';

test.each([
	['needs-input', 'warn'],
	['needs you', 'warn'],
	['needs-you', 'warn'],
	['waiting', 'warn'],
	['paused', 'warn'],
	['blocked', 'warn'],
	['in review', 'warn'],
	['in-review', 'warn'],
	['running', 'info'],
	['working', 'info'],
	['scheduled', 'info'],
	['in-progress', 'info'],
	['in_progress', 'info'],
	['active', 'info'],
	['done', 'ok'],
	['ready', 'ok'],
	['approved', 'ok'],
	['complete', 'ok'],
	['verified', 'ok'],
	['failed', 'error'],
	['error', 'error'],
	['draft', 'neutral'],
	['planned', 'neutral']
] as const)('StatusLabel maps %s to tone=%s', (state, tone) => {
	const { body } = render(StatusLabel, { props: { state } });
	expect(body).toContain('data-harness-component="status-label"');
	expect(body).toContain(`data-status="${state}"`);
	expect(body).toContain(`data-tone="${tone}"`);
	expect(body).toContain(state);
});

test('StatusLabel prefers non-empty status over blank state, supports label override, and falls back to Unavailable', () => {
	const fromStatus = render(StatusLabel, { props: { state: '  ', status: 'Running' } }).body;
	expect(fromStatus).toContain('data-status="running"');
	expect(fromStatus).toContain('data-tone="info"');
	expect(fromStatus).toContain('Running');

	const custom = render(StatusLabel, {
		props: { state: 'in-review', label: 'Opus · needs you' }
	}).body;
	expect(custom).toContain('data-tone="warn"');
	expect(custom).toContain('Opus · needs you');

	const missing = render(StatusLabel, { props: {} }).body;
	expect(missing).toContain('data-status=""');
	expect(missing).toContain('data-tone="neutral"');
	expect(missing).toContain('Unavailable');
});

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
