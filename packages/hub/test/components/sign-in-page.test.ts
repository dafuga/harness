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
	expect(page).toContain('aria-label="Sign in to Harness"');
	expect(page).toContain('Harness Hub');
	expect(page).toContain('See what your agents are doing');
	expect(page).toContain('Use the same account on every device.');
	expect(page.match(/class="google-button/g)).toHaveLength(1);
	expect(page).not.toContain('Mock sign-in');
	expect(page).not.toContain('pvfile');
});

test('an unconfigured deployment never offers a sign-in button', () => {
	const page = gate(false);
	expect(page).toContain('Sign-in is not configured');
	expect(page).not.toContain('google-button');
});

test('SignInPage keeps native auth children inside the shared gate card', async () => {
	const { createRawSnippet } = await import('svelte');
	const { default: SignInPage } =
		await import('../../src/components/accounts-access/SignInPage.svelte');
	const children = createRawSnippet(() => ({
		render: () => '<p data-testid="handoff-slot">Waiting for Google…</p>'
	}));
	const page = render(SignInPage, { props: { children } }).body;
	expect(page).toContain('aria-label="Sign in to Harness"');
	expect(page).toContain('data-testid="handoff-slot"');
	expect(page).toContain('Use the same account on every device.');
});

test('SignInPage renders the Connect this device pairing state without prototype controls', () => {
	const session = {
		status: {
			configured: true,
			clientId: 'fixture',
			actor: null,
			devicePairing: { code: '482916' }
		}
	};
	const page = render(HubRootPage, { context: new Map([[key, { session }]]) }).body;
	expect(page).toContain('Connect this device');
	expect(page).toContain('482 916');
	expect(page).toContain('Waiting for your other device');
	expect(page).toContain('New code');
	expect(page).toContain('Log out');
	expect(page).not.toContain('Pretend it was approved');
});
