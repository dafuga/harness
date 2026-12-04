import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SectionHeading from '../../../../src/built/components/shared-primitives/SectionHeading.svelte';

const visibleText = (body: string) =>
	body
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the design example shows the page title and the Work and Personal group labels', () => {
	const { body } = render(SectionHeading, {
		props: { title: 'Reminders', groups: ['Work', 'Personal'] }
	});
	expect(body).toMatch(/<h2[^>]*>Reminders<\/h2>/);
	expect(body).toMatch(/<h3[^>]*>Work<\/h3>/);
	expect(body).toMatch(/<h3[^>]*>Personal<\/h3>/);
	expect(visibleText(body)).toBe('Reminders Work Personal');
});

test('other props replace every visible label without leaving fixed content behind', () => {
	const { body } = render(SectionHeading, {
		props: { title: 'Inbox', groups: ['Family', 'Errands', 'Later'] }
	});
	expect(visibleText(body)).toBe('Inbox Family Errands Later');
	expect(body).not.toContain('Reminders');
	expect(body).not.toContain('Personal');
});
