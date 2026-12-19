import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { key } from '../../src/utils/development-tooling/browserContext';
import HubRootPage from '../../src/components/projects-sessions/HubRootPage.svelte';

function gate(configured: boolean) {
	const session = { status: { configured, clientId: configured ? 'fixture' : null } };
	return render(HubRootPage, { context: new Map([[key, { session }]]) }).body;
}

test('the signed-out root shows one Google challenge and no mock controls', () => {
	const page = gate(true);
	expect(page).toContain('Harness Hub');
	expect(page).toContain('See what your agents are doing');
	expect(page.match(/class="google-button/g)).toHaveLength(1);
	expect(page).not.toContain('Mock sign-in');
	expect(page).not.toContain('pvfile');
});

test('an unconfigured deployment never offers a sign-in button', () => {
	const page = gate(false);
	expect(page).toContain('Sign-in is not configured');
	expect(page).not.toContain('google-button');
});
