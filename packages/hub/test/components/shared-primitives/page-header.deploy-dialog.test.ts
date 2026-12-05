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

test('the DeployDialog example shows its overline and title', () => {
	const { body } = render(PageHeader, { props: examples.DeployDialog });

	expect(visibleText(body)).toBe('Deploy Promote preprod to production');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Promote preprod to production<\/(?:hx-)?h2>/);
	expect(body).toContain('data-variant="deploy-dialog"');
});

test('the DeployDialog header draws whatever overline and title it is given', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Ship billing hotfix to production',
			overline: 'Release',
			variant: 'deploy-dialog',
			onClose: () => undefined
		}
	});

	expect(visibleText(body)).toBe('Release Ship billing hotfix to production');
	expect(body).not.toContain('Promote preprod to production');
	expect(body).not.toContain('Close conversation');
});
