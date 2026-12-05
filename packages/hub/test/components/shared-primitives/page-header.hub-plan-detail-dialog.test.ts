import { createRawSnippet } from 'svelte';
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

const closeAction = createRawSnippet(() => ({
	render: () =>
		'<button type="button" class="plan-detail-close" aria-label="Close"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg></button>'
}));

test('the plan detail header shows its plan title and project line with Close', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Ship the billing export',
			subtitle: 'Billing · In review',
			variant: 'plan-detail',
			actions: closeAction
		}
	});
	expect(visibleText(body)).toBe('Ship the billing export Billing · In review');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Ship the billing export<\/(?:hx-)?h1>/);
	expect(body).toMatch(/<button[^>]*class="plan-detail-close[ "][^>]*aria-label="Close"/);
});

test('the plan detail header shows different caller-supplied text', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Migrate the search index',
			subtitle: 'Search · Done',
			variant: 'plan-detail',
			actions: closeAction
		}
	});
	expect(visibleText(body)).toBe('Migrate the search index Search · Done');
	expect(body).not.toContain('Ship the billing export');
	expect(body).not.toContain('[plan title]');
});

test('the HubPlanDetailDialog example renders its placeholder text and Close', () => {
	const { body } = render(PageHeader, { props: examples.HubPlanDetailDialog });
	expect(visibleText(body)).toBe('[plan title] [project name] · [state label]');
	expect(body).toContain('aria-label="Close"');
});
