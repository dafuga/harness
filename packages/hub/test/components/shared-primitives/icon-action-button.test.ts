import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconActionButton from '../../../src/components/shared-primitives/IconActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconActionButton draws the done check with its accessible label', () => {
	const { body } = render(IconActionButton, { props: { snooze: false, label: 'Mark done' } });
	expect(visibleText(body)).toBe('');
	expect(body).toContain('aria-label="Mark done"');
	expect(body).toContain('d="M3.5 8.5 6.5 11.5 12.5 4.5"');
	expect(body).toContain('viewBox="0 0 16 16"');
	expect(body).not.toContain('M8 5.2V8l2 1.4');
});

test('IconActionButton draws the snooze clock with its accessible label', () => {
	const { body } = render(IconActionButton, { props: { snooze: true, label: 'Snooze' } });
	expect(visibleText(body)).toBe('');
	expect(body).toContain('aria-label="Snooze"');
	expect(body).toContain('viewBox="0 0 16 16"');
	expect(body).toContain('cx="8"');
	expect(body).toContain('cy="8"');
	expect(body).toContain('r="5.5"');
	expect(body).toContain('d="M8 5.2V8l2 1.4"');
	expect(body).not.toContain('M3.5 8.5 6.5 11.5 12.5 4.5');
});
