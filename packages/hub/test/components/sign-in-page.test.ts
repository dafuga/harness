import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { EmailProofStatus } from '../../src/models/accounts-access/HubAuth.types';
import { key } from '../../src/utils/development-tooling/browserContext';
import HubRootPage from '../../src/components/projects-sessions/HubRootPage.svelte';

function gate(configured: boolean, emailProof?: EmailProofStatus) {
	const session = { emailProof, status: { configured, clientId: configured ? 'fixture' : null } };
	return render(HubRootPage, { context: new Map([[key, { session }]]) }).body;
}

test('the signed-out root shows one Google challenge and no mock controls', () => {
	const page = gate(true);
	expect(page).toContain('aria-label="Sign in to Harness"');
	expect(page).toContain('Harness Hub');
	expect(page).toContain('data-brand-mark="modular-h"');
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

test('pending email replaces Google and promotes sending only before delivery', () => {
	const proof = { email: '••••', sent: false, expiresAt: null };
	const pending = gate(true, proof);
	expect(pending).toContain('Confirm your email address');
	expect(pending).not.toContain('google-button');
	expect(pending.match(/<button[^>]*>/)?.[0]).toContain('primary');
	expect(pending).toContain('Send code');
	expect(pending).toMatch(/<input[^>]*disabled/);
	const sent = gate(true, { ...proof, sent: true, expiresAt: '2030-01-01T12:00:00Z' });
	expect(sent.match(/<button[^>]*>/)?.[0]).not.toContain('primary');
	expect(sent).toContain('Resend code');
	expect(sent).toContain('A code was sent');
	expect(sent).not.toMatch(/<input[^>]*disabled/);
});
