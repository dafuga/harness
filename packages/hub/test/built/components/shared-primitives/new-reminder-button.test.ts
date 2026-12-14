import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewReminderButton from '../../../../src/built/components/shared-primitives/NewReminderButton.svelte';

const visibleText = (body: string) => body.replace(/<[^>]*>/g, '').trim();

test('renders the example label as the only button text', () => {
	const body = render(NewReminderButton, { props: { label: 'New reminder' } }).body;
	expect(body).toMatch(/<button[^>]*type="button"[^>]*>New reminder<\/button>/);
	expect(visibleText(body)).toBe('New reminder');
});

test('renders whatever label the composing part passes', () => {
	const body = render(NewReminderButton, { props: { label: 'Add follow-up' } }).body;
	expect(visibleText(body)).toBe('Add follow-up');
	expect(body).not.toContain('New reminder');
});
