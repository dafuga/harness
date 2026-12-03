import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SectionHeading from '../../../src/components/shared-primitives/SectionHeading.svelte';

const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('renders the page title and the group labels from the example props', () => {
	const { body } = render(SectionHeading, {
		props: { title: 'Reminders', groups: ['Work', 'Personal'] }
	});
	const text = visibleText(body);
	expect(text).toContain('Reminders');
	expect(text).toContain('Work');
	expect(text).toContain('Personal');
	expect(text.indexOf('Work')).toBeLessThan(text.indexOf('Personal'));
});

test('renders whatever title and labels it is given, not fixed content', () => {
	const { body } = render(SectionHeading, {
		props: { title: 'Follow-ups', groups: ['Team', 'Home', 'Errands'] }
	});
	const text = visibleText(body);
	expect(text).toContain('Follow-ups');
	expect(text).toContain('Team');
	expect(text).toContain('Home');
	expect(text).toContain('Errands');
	expect(text).not.toContain('Reminders');
	expect(text).not.toContain('Personal');
});
