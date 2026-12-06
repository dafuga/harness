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

test('StatusChip neutral tone shows the member role it is given, without an icon', () => {
	const owner = render(StatusChip, { props: examples.HubMembersPage });
	const viewer = render(StatusChip, { props: { text: 'Viewer', tone: 'neutral' } });
	expect(visibleText(owner.body)).toBe('Owner');
	expect(visibleText(viewer.body)).toBe('Viewer');
	expect(owner.body).toMatch(/class="[^"]*\bneutral\b[^"]*"/);
	expect(viewer.body).toMatch(/class="[^"]*\bneutral\b[^"]*"/);
	expect(owner.body).not.toContain('status-chip-icon');
	expect(viewer.body).not.toContain('status-chip-icon');
});

test('StatusChip neutral tone paints with shared tokens and no literal colour', () => {
	const source = readFileSync(
		fileURLToPath(
			new URL('../../../src/components/shared-primitives/StatusChip.svelte', import.meta.url)
		),
		'utf8'
	);
	const start = source.indexOf('.status-chip.neutral');
	const neutralRule = source.slice(start, source.indexOf('}', start) + 1);
	expect(neutralRule).toContain('var(--hx-color-surface-raised)');
	expect(neutralRule).toContain('var(--hx-color-text-supporting)');
	expect(neutralRule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});
