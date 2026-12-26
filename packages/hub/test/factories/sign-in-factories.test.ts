import { test, expect, vi } from 'vitest';
import { signInState, deviceApproval } from '../../src/lib/factories/SignInFactory';
import { signInServerFactory } from '../../src/lib/factories/SignInServerFactory';

test('pending verification never starts another Google challenge', () => {
	const status = { configured: true, clientId: 'client', actor: null };
	expect(signInState(null, false).screen).toBe('checking');
	expect(signInState(status, false).screen).toBe('google');
	expect(signInState(status, true)).toEqual({ screen: 'email-proof' });
	expect(signInState({ ...status, configured: false }, false).screen).toBe('unavailable');
});
test('only a pending, unblocked device request allows a complete code', () => {
	for (const state of ['unavailable', 'approved', 'reading', 'expired'] as const)
		expect(deviceApproval(state, 'ABCD-EFGH', false)).toBeNull();
	expect(deviceApproval('pending', 'ABCD-EFGH', true)).toBeNull();
	expect(deviceApproval('pending', 'ABCD', false)).toBeNull();
	expect(deviceApproval('pending', 'abcd efgh', false)).toBe('ABCD-EFGH');
});
test('dispatch only to the exact trusted method and prevent shadowing the login routes', async () => {
	const route = vi.fn(async () => new Response(null, { status: 204 }));
	const core = { status: route, challenge: route, google: route, logout: route };
	expect(() => signInServerFactory(core, { 'POST /api/auth/google': route })).toThrow();
	const handle = signInServerFactory(core, { 'GET /api/account/devices': route });
	expect(await handle(new Request('https://example.test/api/outside'))).toBeNull();
	const wrongMethod = await handle(new Request('https://example.test/api/auth/google'));
	expect(wrongMethod?.status).toBe(405);
	expect(wrongMethod?.headers.get('cache-control')).toBe('private, no-store');
	expect(await wrongMethod?.json()).toEqual({ error: 'method-not-allowed' });
	const unknown = await handle(new Request('https://example.test/api/auth/unknown'));
	expect(unknown?.status).toBe(404);
	expect(await unknown?.json()).toEqual({ error: 'not-found' });
	expect(route).not.toHaveBeenCalled();
	expect((await handle(new Request('https://example.test/api/account/devices')))?.status).toBe(204);
});
