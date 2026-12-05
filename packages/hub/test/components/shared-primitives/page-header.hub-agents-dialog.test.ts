import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the agents dialog header shows its example title and count line beside a Close control', () => {
	const { body } = render(PageHeader, { props: examples.HubAgentsDialog });
	expect(visibleText(body)).toBe('Agents 3 working · 6 agents on 3 computers');
	expect(body).toContain('data-variant="agents-dialog"');
	expect(body).toContain('aria-label="Close"');
});

test('the agents dialog header renders caller-supplied title, count line and Close label', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Agents',
			subtitle: '1 working · 2 agents on 1 computer',
			variant: 'agents-dialog',
			closeLabel: 'Close agents'
		}
	});
	expect(visibleText(body)).toBe('Agents 1 working · 2 agents on 1 computer');
	expect(body).toContain('aria-label="Close agents"');
	expect(body).not.toContain('aria-label="Close"');
});
