import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import { isWiredFactory } from '../../src/lib/explorer/readFactoryMetadata';
import { VaultFactory, projectRequests } from '../../src/lib/factories/VaultFactory';
import { signInState, deviceApproval } from '../../src/lib/factories/SignInFactory';
import { signInServerFactory } from '../../src/lib/factories/SignInServerFactory';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

const AUTH_ROUTES = [
	'/api/auth/status',
	'/api/auth/challenge',
	'/api/auth/google',
	'/api/auth/logout',
	'/api/auth/email/start',
	'/api/auth/email/verify',
	'/api/auth/native/start',
	'/api/auth/native/approve',
	'/api/auth/native/return',
	'/api/auth/native/devices',
	'/api/account/devices',
	'/api/auth/native/poll',
	'/api/auth/native/exchange',
	'/api/github/status',
	'/api/github/connect',
	'/api/github/callback',
	'/api/github/repositories',
	'/api/github/disconnect'
] as const;

test('VaultFactory, SignInFactory, and SignInServerFactory designs are registered in Explore with contracts and Used by', () => {
	const snapshot = readLiveProjectParts(REPO_ROOT);
	const byName = new Map(snapshot.factories.map((factory) => [factory.name, factory]));

	for (const name of ['VaultFactory', 'SignInFactory', 'SignInServerFactory'] as const) {
		const specPath = join(REPO_ROOT, 'designs', 'factories', name, 'factory.json');
		expect(existsSync(specPath), `missing design for ${name}`).toBe(true);
		const spec = JSON.parse(readFileSync(specPath, 'utf8')) as {
			name: string;
			context: { environment: string };
			steps: Array<{ placement: string }>;
		};
		expect(spec.name).toBe(name);
		expect(spec.context.environment).toBe('live');
		const entry = byName.get(name);
		expect(entry, `${name} missing from Explore snapshot`).toBeDefined();
		expect(entry?.stepCount).toBeGreaterThan(0);
		expect(entry?.contract?.inputs.length).toBeGreaterThan(0);
		expect(entry?.contract?.outputs.length).toBeGreaterThan(0);
	}

	const vault = byName.get('VaultFactory')!;
	expect(vault.usedBy).toEqual(['VaultServerFactory', 'VaultPage', 'VaultRequest']);
	expect(isWiredFactory('VaultFactory')).toBe(true);

	const signIn = byName.get('SignInFactory')!;
	expect(signIn.usedBy).toEqual(['LoginPanel', 'NativeApproval']);
	expect(isWiredFactory('SignInFactory')).toBe(true);

	const signInServer = byName.get('SignInServerFactory')!;
	expect(signInServer.status).toBe('Complete');
	expect(isWiredFactory('SignInServerFactory')).toBe(true);
	expect(signInServer.usedBy).toContain('HubAuthController');
	expect(signInServer.usedBy).not.toContain('/api/[...path]');
	expect(signInServer.usedBy).not.toContain('/api/account/devices/approve');
	for (const route of AUTH_ROUTES) {
		expect(signInServer.usedBy, `SignInServerFactory missing ${route}`).toContain(route);
	}
	const gatewayOwners = snapshot.factories
		.filter((f) => f.usedBy.includes('/api/[...path]'))
		.map((f) => f.name);
	expect(gatewayOwners).toEqual(['GatewayServerFactory']);
});

test('VaultFactory design stays separate from SecureBrowserServerFactory', () => {
	const raw = readFileSync(
		join(REPO_ROOT, 'designs', 'factories', 'VaultFactory', 'factory.json'),
		'utf8'
	);
	const spec = JSON.parse(raw) as {
		steps: Array<{ placement: string }>;
		interface: { inputs: Array<{ name: string }> };
	};
	expect(spec.steps.every((step) => step.placement === 'client')).toBe(true);
	expect(spec.interface.inputs.map((i) => i.name)).not.toContain('secureBrowserHostReceipt');
});

test('VaultFactory strips secrets and trust flags and rejects expired or malformed entries', () => {
	const now = 1_000_000;
	const id = '11111111-1111-4111-8111-111111111111';
	const projected = projectRequests(
		[
			{
				id,
				code: '123456',
				expiresAt: now + 60_000,
				node: 'claude-cloud',
				pairUntil: now + 30_000,
				status: 'pending',
				secret: 'should-be-stripped',
				pollHash: 'should-be-stripped',
				verified: true
			},
			{
				id: '22222222-2222-4222-8222-222222222222',
				code: '654321',
				expiresAt: now + 60_000,
				node: 'claude-cloud',
				pairUntil: now - 1,
				status: 'pending'
			},
			{
				id: '33333333-3333-4333-8333-333333333333',
				code: '111222',
				expiresAt: now,
				node: 'claude-cloud',
				pairUntil: now + 30_000,
				status: 'approved'
			}
		],
		now
	);
	expect(projected).toEqual([
		{
			id,
			code: '123456',
			expiresAt: now + 60_000,
			node: 'claude-cloud',
			pairUntil: now + 30_000,
			status: 'pending'
		}
	]);

	const intent = VaultFactory(
		'approve',
		{ id, code: '123456', expiresAt: now + 60_000, signature: 'sig', verified: true, session: 's' },
		now
	);
	expect(intent).toEqual({ action: 'approve', id, code: '123456', expiresAt: now + 60_000 });
	expect(VaultFactory('deny', { id, code: '123456', expiresAt: now }, now)).toBeNull();
	expect(VaultFactory('approve', { id, code: '12ab56', expiresAt: now + 60_000 }, now)).toBeNull();
});

test('SignInFactory projects every screen without exposing credentials and gates device approval', () => {
	const base = { configured: true, clientId: 'client-id', actor: null };
	const actor = {
		id: 'actor-1',
		email: 'owner@example.test',
		name: 'Owner',
		emailVerified: true as const
	};
	expect(signInState(null, false)).toEqual({ screen: 'checking' });
	expect(signInState(undefined, true)).toEqual({ screen: 'checking' });
	expect(signInState({ ...base, actor }, false)).toEqual({ screen: 'signed-in' });
	expect(signInState({ ...base, configured: false }, false)).toEqual({ screen: 'unavailable' });
	expect(signInState({ ...base, clientId: null }, false)).toEqual({ screen: 'unavailable' });
	expect(signInState(base, true)).toEqual({ screen: 'email-proof' });
	expect(signInState(base, false)).toEqual({ screen: 'google', clientId: 'client-id' });
	expect(deviceApproval('pending', 'ab cd-efgh', false)).toBeNull();
	expect(deviceApproval('pending', 'abcd efgh', false)).toBe('ABCD-EFGH');
	expect(deviceApproval('pending', 'abcd-efgh', true)).toBeNull();
	for (const state of ['reading', 'approved', 'expired', 'unavailable'] as const) {
		expect(deviceApproval(state, 'ABCD-EFGH', false)).toBeNull();
	}
});

test('SignInServerFactory refuses duplicate core routes, non-auth paths, wrong methods, and converts thrown errors', async () => {
	const ok = vi.fn(async () => new Response(null, { status: 204 }));
	const boom = vi.fn(async () => {
		throw new Error('boom');
	});
	const core = { status: ok, challenge: ok, google: ok, logout: ok };
	for (const route of [
		'GET /api/auth/status',
		'POST /api/auth/challenge',
		'POST /api/auth/google',
		'POST /api/auth/logout'
	]) {
		expect(() => signInServerFactory(core, { [route]: ok })).toThrow(
			'Duplicate authentication route'
		);
	}
	const handle = signInServerFactory(core, {
		'POST /api/auth/native/approve': ok,
		'POST /api/auth/email/verify': boom
	});
	expect(await handle(new Request('https://hub.example/api/projects'))).toBeNull();
	expect(await handle(new Request('https://hub.example/api/account/devices/approve'))).toBeNull();
	const missing = await handle(new Request('https://hub.example/api/auth/unknown'));
	expect(missing?.status).toBe(404);
	const wrongMethod = await handle(
		new Request('https://hub.example/api/auth/native/approve', { method: 'GET' })
	);
	expect(wrongMethod?.status).toBe(405);
	const approved = await handle(
		new Request('https://hub.example/api/auth/native/approve', { method: 'POST' })
	);
	expect(approved?.status).toBe(204);
	const failed = await handle(
		new Request('https://hub.example/api/auth/email/verify', { method: 'POST' })
	);
	expect(failed?.status).toBe(500);
	expect(await failed?.json()).toEqual({ error: 'auth-unavailable' });
	expect(ok).toHaveBeenCalledTimes(1);
	expect(boom).toHaveBeenCalledTimes(1);
});
