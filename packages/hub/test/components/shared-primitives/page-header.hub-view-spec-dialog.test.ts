import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the View Spec dialog header shows its title, source line and Close', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Spec review',
			subtitle: 'Notes app · notification-service.md · PR 12',
			variant: 'view-spec-dialog',
			closeLabel: 'Close'
		}
	});
	expect(visibleText(body)).toBe('Spec review Notes app · notification-service.md · PR 12 ×');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Spec review<\/(?:hx-)?h2>/);
	expect(body).toMatch(/<button[^>]*class="view-spec-close[ "][^>]*aria-label="Close"/);
});

test('the View Spec dialog header shows different caller-supplied text and close label', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Plan review',
			subtitle: 'Billing app · invoices.md · PR 7',
			variant: 'view-spec-dialog',
			closeLabel: 'Dismiss'
		}
	});
	expect(visibleText(body)).toBe('Plan review Billing app · invoices.md · PR 7 ×');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('Spec review');
	expect(body).not.toContain('aria-label="Close"');
});
