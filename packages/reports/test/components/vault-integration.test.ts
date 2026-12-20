import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';
import { native, sharedProps, view } from './hub-personal-workspace.fixture';

const now = view.now;
const id = '11111111-1111-4111-8111-111111111111';
const vaultPayload = {
	paired: true,
	verifiedDevice: true,
	activeRequest: {
		id,
		who: 'Release Agent',
		what: 'Approve cloud grant',
		code: '482910',
		expiresAt: now + 60_000,
		secret: 'LEAK-REQ'
	} as never,
	secretRequirement: {
		id: 'sec-1',
		kind: 'password' as const,
		label: 'Staging login',
		site: 'https://staging.example.test/login?k=1',
		value: 'LEAK-SEC'
	} as never,
	secureBrowser: {
		site: 'https://auth.example.test/signin?code=LEAK-SB',
		timeLeft: 90,
		status: 'active' as const
	},
	pairingRows: [
		{
			id,
			code: '482910',
			expiresAt: now + 60_000,
			node: 'claude-cloud',
			pairUntil: now + 30_000,
			status: 'pending',
			pollHash: 'LEAK-POLL',
			signature: 'LEAK-SIG'
		},
		{
			id: '22222222-2222-4222-8222-222222222222',
			code: '999999',
			expiresAt: now - 1000,
			node: 'claude-cloud',
			pairUntil: now - 500,
			status: 'pending'
		}
	],
	onApprove: () => {},
	onDeny: () => {},
	onSaveSecret: () => {},
	onHandBack: () => {},
	onStopBrowser: () => {}
};

test('VaultPage integrates all three parts, VaultFactory pairing rows, and redacts secrets on web', () => {
	const web = render(VaultPage, {
		props: {
			pending: 1,
			paired: true,
			authorized: true,
			now,
			open: () => {},
			activeRequest: vaultPayload.activeRequest,
			secretRequirement: vaultPayload.secretRequirement,
			secureBrowser: vaultPayload.secureBrowser,
			pairingRows: vaultPayload.pairingRows,
			onApprove: vaultPayload.onApprove,
			onDeny: vaultPayload.onDeny,
			onSaveSecret: vaultPayload.onSaveSecret,
			onHandBack: vaultPayload.onHandBack,
			onStopBrowser: vaultPayload.onStopBrowser
		}
	}).body;
	expect(web).toContain('data-part="VaultRequest"');
	expect(web).toContain('data-part="SecretForm"');
	expect(web).toContain('data-part="SecureBrowser"');
	expect(web).toContain('Match code 482910');
	expect(web).not.toContain('Match code 999999');
	expect(web).not.toContain('<input');
	expect(web).toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(web).toMatch(/disabled=""[^>]*>\s*Deny/);
	for (const leak of ['LEAK-REQ', 'LEAK-SEC', 'LEAK-SB', 'LEAK-POLL', 'LEAK-SIG']) {
		expect(web).not.toContain(leak);
	}
});

test('VaultPage shows unavailable states for null/malformed payloads and blocks unauthorized views', () => {
	const unknown = render(VaultPage, {
		props: {
			paired: true,
			authorized: true,
			activeRequest: null,
			secretRequirement: null,
			secureBrowser: null,
			pairingRows: [{ bad: true }]
		}
	}).body;
	expect(unknown).toContain('Vault request unavailable.');
	expect(unknown).toContain('Secret form unavailable.');
	expect(unknown).toContain('Secure browser unavailable.');
	expect(unknown).not.toContain('Pairing requests');

	const blocked = render(VaultPage, {
		props: {
			paired: true,
			authorized: false,
			verifiedDevice: true,
			activeRequest: vaultPayload.activeRequest,
			secretRequirement: vaultPayload.secretRequirement,
			secureBrowser: vaultPayload.secureBrowser,
			pairingRows: vaultPayload.pairingRows,
			onApprove: vaultPayload.onApprove,
			onSaveSecret: vaultPayload.onSaveSecret
		}
	}).body;
	for (const hidden of ['Approve cloud grant', 'Staging login', 'auth.example.test', '482910']) {
		expect(blocked).not.toContain(hidden);
	}
	expect(blocked).toContain('Vault request unavailable.');
	expect(blocked).toContain('Secret form unavailable.');
	expect(blocked).toContain('Secure browser unavailable.');
});

test('VaultPage enables Approve/Deny and native secret input only on a verified device', () => {
	const verified = render(VaultPage, {
		props: {
			paired: true,
			authorized: true,
			verifiedDevice: true,
			now,
			activeRequest: vaultPayload.activeRequest,
			secretRequirement: vaultPayload.secretRequirement,
			onApprove: vaultPayload.onApprove,
			onDeny: vaultPayload.onDeny,
			onSaveSecret: vaultPayload.onSaveSecret
		}
	}).body;
	expect(verified).toContain('type="password"');
	expect(verified).not.toMatch(/disabled=""[^>]*>\s*Approve/);
});

test('HubPersonalWorkspace blocks verifiedDevice on web, blocks non-owners, and shows vaultError once', () => {
	const web = render(HubPersonalWorkspace, {
		props: {
			...sharedProps,
			initialPage: 'vault',
			vaultError: 'Vault timeout',
			vault: vaultPayload
		}
	}).body;
	expect(web.match(/Vault timeout/g)).toHaveLength(1);
	expect(web).not.toContain('type="password"');
	expect(web).toMatch(/disabled=""[^>]*>\s*Approve/);

	const nonOwner = render(HubPersonalWorkspace, {
		props: {
			...sharedProps,
			view: { ...view, owner: false, native },
			initialPage: 'vault',
			onOpenVault: () => {},
			vault: vaultPayload
		}
	}).body;
	expect(nonOwner).not.toContain('Approve cloud grant');
	expect(nonOwner).not.toContain('Staging login');
	expect(nonOwner).not.toContain('auth.example.test');
	expect(nonOwner).toContain('Vault request unavailable.');

	const verifiedNative = render(HubPersonalWorkspace, {
		props: {
			...sharedProps,
			view: { ...view, native },
			initialPage: 'vault',
			onOpenVault: () => {},
			vault: vaultPayload
		}
	}).body;
	expect(verifiedNative).toContain('type="password"');
	expect(verifiedNative).not.toMatch(/disabled=""[^>]*>\s*Approve/);
});
