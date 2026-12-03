import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SectionHeading, {
	example
} from '../../../src/components/shared-primitives/SectionHeading.svelte';

const visibleText = (body: string) =>
	body
		.replace(/<[^>]+>/g, ' ')
		.split(/\s+/)
		.filter(Boolean)
		.join(' ');

test('renders the example page title and both group labels as visible text', () => {
	const body = render(SectionHeading, { props: example }).body;
	expect(visibleText(body)).toBe('Reminders Work Personal');
	expect(body).toMatch(/<h2[^>]*>Reminders<\/h2>/);
	expect(body).toMatch(/<h3[^>]*>Work<\/h3>/);
	expect(body).toMatch(/<h3[^>]*>Personal<\/h3>/);
});

test('renders different props rather than fixed content', () => {
	const body = render(SectionHeading, {
		props: { title: 'Tasks', groups: ['Home', 'Office', 'Errands'] }
	}).body;
	expect(visibleText(body)).toBe('Tasks Home Office Errands');
	expect(body).not.toContain('Reminders');
	expect(body).not.toContain('Personal');
});
