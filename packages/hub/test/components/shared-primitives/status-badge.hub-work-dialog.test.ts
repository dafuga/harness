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

/** The due rules, read from the due selector to the end of the style block. */
const dueRules = source.slice(source.indexOf('.status-badge.due {'), source.indexOf('</style>'));

test('StatusBadge due variant shows the overdue text of the work dialog', () => {
	const overdue = render(StatusBadge, { props: examples.HubWorkDialog });
	expect(visibleText(overdue.body)).toBe('overdue 20m');
});

test('StatusBadge due variant shows a second due-time text from its own props', () => {
	const tomorrow = render(StatusBadge, {
		props: { text: 'tomorrow 07:00', tone: 'neutral', variant: 'due' }
	});
	expect(visibleText(tomorrow.body)).toBe('tomorrow 07:00');
});

test('StatusBadge due variant draws no decorative dot and adds only the due class', () => {
	const { body } = render(StatusBadge, { props: examples.HubWorkDialog });
	expect(body).toMatch(/class="status-badge error[^"]*\bdue\b/);
	expect(body).not.toMatch(/status-badge-dot/);

	const plain = render(StatusBadge, { props: { text: 'in 25m', tone: 'warning' } });
	expect(plain.body).toMatch(/aria-hidden="true" class="status-badge-dot\b/);
	expect(plain.body).not.toMatch(/class="[^"]*\bdue\b/);
});

test('StatusBadge due variant paints the pill with shared tokens and no literal colour', () => {
	expect(dueRules).toContain('background: var(--hx-color-chip-need);');
	expect(dueRules).toContain('color: var(--hx-color-warning-text);');
	expect(dueRules).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});

test('StatusBadge due variant sets the design box, type and line metrics', () => {
	expect(dueRules).toContain('box-sizing: border-box;');
	expect(dueRules).toContain('height: 20px;');
	expect(dueRules).toContain('padding: 3px 9px;');
	expect(dueRules).toContain('border: 0;');
	expect(dueRules).toContain('font-size: 11px;');
	expect(dueRules).toContain('font-weight: 600;');
	expect(dueRules).toContain('letter-spacing: normal;');
	expect(dueRules).toContain('line-height: normal;');
});

test('StatusBadge due text stays on one line through the shared nowrap base', () => {
	const base = source.slice(
		source.indexOf('.status-badge {'),
		source.indexOf('.status-badge-dot {')
	);
	expect(base).toContain('white-space: nowrap;');
});
