import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusBadge, {
	examples
} from '../../../src/components/shared-primitives/StatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const source = readFileSync(
	fileURLToPath(
		new URL('../../../src/components/shared-primitives/StatusBadge.svelte', import.meta.url)
	),
	'utf8'
);

test('StatusBadge outlined live badge shows the live text beside its dot', () => {
	const live = render(StatusBadge, { props: examples.PrivateBrowsersPage });
	expect(visibleText(live.body)).toBe('live');
	expect(live.body).toMatch(/class="status-badge success[^"]*\boutlined\b/);
	expect(live.body).toMatch(/aria-hidden="true" class="status-badge-dot\b/);
});

test('StatusBadge without the variant keeps the default look for another status', () => {
	const approved = render(StatusBadge, { props: { text: 'approved 3 Dec', tone: 'success' } });
	expect(visibleText(approved.body)).toBe('approved 3 Dec');
	expect(approved.body).not.toMatch(/\boutlined\b/);
});

test('StatusBadge outlined variant paints with shared tokens and no literal colour', () => {
	const outlined = source.slice(source.indexOf('.status-badge.outlined {'));
	expect(outlined).toContain('var(--hx-color-success-soft)');
	expect(outlined).toContain('var(--hx-color-success-line)');
	expect(outlined).toContain('var(--hx-color-success-ink)');
	expect(outlined).toContain('var(--hx-color-chip-run-text)');
	expect(outlined).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});

test('StatusBadge default success tone still paints the chip-run fill', () => {
	const success = source.slice(source.indexOf('\n\t.success {'), source.indexOf('\n\t.error {'));
	expect(success).toContain('var(--hx-color-chip-run)');
	expect(success).not.toContain('outlined');
});
