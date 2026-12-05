import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import Designs from '../../../src/routes/(planning-collaboration)/designs/+page.svelte';

const { session } = vi.hoisted(() => ({
	session: { actor: null as { id: string } | null, status: null, error: '' }
}));
vi.mock('../../../src/utils/development-tooling/browserContext', () => ({
	browserContext: () => ({ session })
}));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/designs') } }));

test('the Designs route gates project content on session identity', () => {
	session.actor = null;
	const signedOut = render(Designs).body;
	expect(signedOut).toContain('Checking sign-in');
	expect(signedOut).not.toContain('add-design-button');

	session.actor = { id: 'fixture' };
	const signedIn = render(Designs).body;
	expect(signedIn).toContain('Harness · Designs');
	expect(signedIn).toContain('Loading projects');
	expect(signedIn).toContain('data-harness-component="add-design-button"');
	expect(signedIn).not.toMatch(
		/<button[^>]+disabled[^>]*data-harness-component="add-design-button"/
	);
	expect(signedIn).not.toContain('Creating designs is unavailable');
	expect(signedIn).not.toContain('Filter designs by project');
});
