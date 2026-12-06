import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusChip, { examples } from '../../../src/components/shared-primitives/StatusChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusChip warning tone shows the laptop status text with its icon', () => {
	const laptop = render(StatusChip, { props: examples.HubRemindersPage });
	const due = render(StatusChip, { props: { text: 'Due now', tone: 'warning' } });
	expect(visibleText(laptop.body)).toBe('Laptop overloaded');
	expect(visibleText(due.body)).toBe('Due now');
	expect(laptop.body).toMatch(/<svg class="status-chip-icon[^"]*"/);
});

test('StatusChip warning tone paints with shared tokens and no literal colour', () => {
	const source = readFileSync(
		fileURLToPath(
			new URL('../../../src/components/shared-primitives/StatusChip.svelte', import.meta.url)
		),
		'utf8'
	);
	const warningRule = source.slice(
		source.indexOf('.status-chip.warning'),
		source.indexOf('.status-chip-icon')
	);
	expect(warningRule).toContain('var(--hx-color-warning-soft)');
	expect(warningRule).toContain('var(--hx-color-border-strong)');
	expect(warningRule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});
