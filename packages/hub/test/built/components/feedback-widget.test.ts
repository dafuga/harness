import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FeedbackWidget from '../../../src/built/components/feedback/FeedbackWidget.svelte';

test('shows floating trigger when closed and hides it when open or another panel is open (x7t8pc)', () => {
	const closed = render(FeedbackWidget, { props: { open: false, panelOpen: false } }).body;
	expect(closed).toContain('Open feedback');
	expect(closed).not.toContain('Send feedback');

	const sidePanelOpen = render(FeedbackWidget, { props: { open: false, panelOpen: true } }).body;
	expect(sidePanelOpen).not.toContain('Open feedback');

	const dialogOpen = render(FeedbackWidget, { props: { open: true, panelOpen: false } }).body;
	expect(dialogOpen).not.toContain('Open feedback');
	expect(dialogOpen).toContain('Send feedback');
});

test('renders category buttons, sample mode notice, and error alert in open dialog', () => {
	const body = render(FeedbackWidget, {
		props: {
			open: true,
			sampleMode: true,
			route: '/projects/harness',
			errorMessage: 'Something went wrong sending feedback. Try again.'
		}
	}).body;
	expect(body).toContain('Current page · /projects/harness');
	expect(body).toContain('Bug');
	expect(body).toContain('Design');
	expect(body).toContain('Idea');
	expect(body).toContain('Sample mode: preview only');
	expect(body).toContain('Something went wrong sending feedback. Try again.');
});
