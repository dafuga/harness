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

test('StatusBadge HubMembersPage variant shows the Pending text and a second status text', () => {
	const pending = render(StatusBadge, { props: examples.HubMembersPage });
	const invited = render(StatusBadge, {
		props: { text: 'Invite sent 2 days ago', tone: 'warning', variant: 'compact' }
	});
	expect(visibleText(pending.body)).toBe('Pending');
	expect(visibleText(invited.body)).toBe('Invite sent 2 days ago');
});

/** The class names on the badge's root element; Svelte adds its own scoped class beside them. */
const rootClasses = (body: string) => body.match(/<span class="([^"]*)"/)?.[1]?.split(' ') ?? [];

test('StatusBadge compact variant draws the warning tone with no decorative dot', () => {
	const { body } = render(StatusBadge, { props: examples.HubMembersPage });
	const plain = render(StatusBadge, { props: { text: 'Pending', tone: 'warning' } });
	expect(rootClasses(body)).toEqual(expect.arrayContaining(['status-badge', 'warning', 'compact']));
	expect(body).not.toMatch(/status-badge-dot/);
	expect(rootClasses(plain.body)).not.toContain('compact');
	expect(plain.body).toMatch(/aria-hidden="true" class="status-badge-dot\b/);
});

test('StatusBadge compact variant paints with shared soft tokens and no literal colour', () => {
	const source = readFileSync(
		fileURLToPath(
			new URL('../../../src/components/shared-primitives/StatusBadge.svelte', import.meta.url)
		),
		'utf8'
	);
	const compactRules = source.slice(
		source.indexOf('.status-badge.compact'),
		source.indexOf('</style>')
	);
	expect(compactRules).toContain('var(--hx-color-warning-soft)');
	expect(compactRules).toContain('padding: 2px 8px;');
	expect(compactRules).toContain('line-height: normal;');
	expect(compactRules).toContain('letter-spacing: normal;');
	expect(compactRules).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});
