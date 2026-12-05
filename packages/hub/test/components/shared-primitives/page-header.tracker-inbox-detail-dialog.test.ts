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

test('the TrackerInboxDetailDialog header draws the title, project, issue id and status from its props', () => {
	const { body } = render(PageHeader, {
		props: {
			variant: 'tracker-inbox-detail-dialog',
			title: 'Weekly report export format',
			project: 'Harness reports',
			issueId: '8f3c21a',
			status: 'Blocked'
		}
	});
	expect(visibleText(body)).toBe('Weekly report export format Harness reports · 8f3c21a · Blocked');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Weekly report export format<\/(?:hx-)?h1>/);
});

test('a different set of props replaces every text of the header', () => {
	const { body } = render(PageHeader, {
		props: {
			variant: 'tracker-inbox-detail-dialog',
			title: 'Invoice totals',
			project: 'Billing',
			issueId: 'a91d02e',
			status: 'Ready'
		}
	});
	expect(visibleText(body)).toBe('Invoice totals Billing · a91d02e · Ready');
});

test('the TrackerInboxDetailDialog example keeps its own props', () => {
	const { body } = render(PageHeader, { props: examples.TrackerInboxDetailDialog });
	expect(visibleText(body)).toBe('Weekly report export format Harness reports · 8f3c21a · Blocked');
});
