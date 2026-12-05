import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusBadge, { example } from '../../../src/components/shared-primitives/StatusBadge.svelte';
import type { StatusBadgeProps } from '../../../src/components/shared-primitives/StatusBadge.types';

const statuses: StatusBadgeProps[] = [
	example,
	{ tone: 'success', text: 'approved 3 Dec' },
	{ tone: 'error', text: 'redraw requested' },
	{ tone: 'neutral', text: 'Review unavailable' }
];

test.each(statuses)('StatusBadge renders $tone status text and a decorative dot', (props) => {
	const { body } = render(StatusBadge, { props });
	expect(body).toContain(props.text);
	expect(body).toMatch(new RegExp(`class="status-badge ${props.tone}\\b`));
	expect(body).toMatch(/aria-hidden="true" class="status-badge-dot\b/);
});
