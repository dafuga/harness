import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StepList from '../../../src/components/projects-sessions/hub-home/StepList.svelte';

const sampleSteps = [
	{ id: 's1', label: 'Inspect contracts', status: 'done' as const },
	{ id: 's2', label: 'Run unit tests', status: 'current' as const, detail: 'Checking edge cases' },
	{ id: 's3', label: 'Capture screenshots', status: 'pending' as const }
];

test('renders nothing when steps array is empty', () => {
	const { body } = render(StepList, { props: { steps: [] } });
	expect(body.replace(/<!--.*?-->/g, '').trim()).toBe('');
});

test('renders progress summary, current step marker, and optional detail', () => {
	const { body } = render(StepList, { props: { steps: sampleSteps, label: 'Task steps' } });
	expect(body).toContain('data-harness-component="step-list"');
	expect(body).toContain('data-part="StepList"');
	expect(body).toContain('aria-label="Task steps"');
	expect(body).toContain('aria-label="1 of 3 complete"');
	expect(body).toContain('1 of 3 steps done');
	expect(body).toContain('aria-current="step"');
	expect(body).toContain('Checking edge cases');
	expect(body).not.toContain('Show 1 completed step');
});

test('foldDone hides completed steps initially and uses singular or plural toggle copy', () => {
	const oneDone = render(StepList, { props: { steps: sampleSteps, foldDone: true } }).body;
	expect(oneDone).toContain('aria-expanded="false"');
	expect(oneDone).toContain('Show 1 completed step');
	expect(oneDone).not.toContain('Inspect contracts');
	expect(oneDone).toContain('Run unit tests');
	expect(oneDone).toContain('Capture screenshots');

	const twoDone = render(StepList, {
		props: {
			steps: [
				{ id: 'a', label: 'First done', status: 'done' },
				{ id: 'b', label: 'Second done', status: 'done' },
				{ id: 'c', label: 'Still open', status: 'pending' }
			],
			foldDone: true
		}
	}).body;
	expect(twoDone).toContain('Show 2 completed steps');
	expect(twoDone).not.toContain('First done');
	expect(twoDone).not.toContain('Second done');
	expect(twoDone).toContain('Still open');
});
