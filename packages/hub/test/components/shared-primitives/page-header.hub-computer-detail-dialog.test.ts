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

test('the computer detail header shows its computer name and status', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Studio Mac mini',
			status: 'Online',
			variant: 'computer-detail'
		}
	});
	expect(visibleText(body)).toBe('Studio Mac mini Online');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Studio Mac mini<\/(?:hx-)?h1>/);
	expect(body).toMatch(/<span class="page-header-status[ "][^>]*>/);
});

test('the computer detail header shows different caller-supplied text', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Build box',
			status: 'Paused',
			variant: 'computer-detail'
		}
	});
	expect(visibleText(body)).toBe('Build box Paused');
	expect(body).not.toContain('Studio Mac mini');
	expect(body).not.toContain('{computer name}');
});

test('the HubComputerDetailDialog example renders its placeholder text', () => {
	const { body } = render(PageHeader, { props: examples.HubComputerDetailDialog });
	expect(visibleText(body)).toBe('{computer name} {status}');
});
