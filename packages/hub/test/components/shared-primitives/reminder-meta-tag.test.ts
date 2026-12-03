import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderMetaTag, {
	example
} from '../../../src/components/shared-primitives/ReminderMetaTag.svelte';

const text = (label: string) => render(ReminderMetaTag, { props: { label } }).body;

test('the design example shows its label as visible text', () => {
	expect(text(example.label)).toContain('Atlas · Weekly');
	expect(text(example.label)).toMatch(
		/<span class="reminder-meta-tag[^"]*">Atlas · Weekly<\/span>/
	);
});

test('a different label renders its own text, not the example', () => {
	const body = text('Due now');
	expect(body).toContain('Due now');
	expect(body).not.toContain('Atlas');
});
