import { expect, test } from 'vitest';
import { remoteHostsData } from '../../src/lib/networking-security/remoteHostsData';
import { HubRemoteController } from '../../src/routes/api/[...path]/hub-api-controller/HubRemoteController';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import type { HubRemoteRuntime } from '../../src/utils/networking-security/hubRemote';
import { ORIGIN } from '../support/authFixture';
import { actor } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

const hostId = 'a'.repeat(40);

function fakeRemote(): HubRemoteRuntime {
	return {
		origin: 'https://relay.example',
		relay: {
			computers: async (_owner, accountOnly) => [
				{ hostId, name: accountOnly ? 'Linked Mac' : 'All Mac', online: true, registeredAt: 1, devices: [] }
			]
		} as unknown as HubRemoteRuntime['relay']
	};
}

test('GET /api/remote/hosts parity: old HubRemoteController vs hubRouteShell + remoteHostsData.computers', async () => {
	const auth = await createRealSessionHarness();
	const remote = fakeRemote();
	const oldController = new HubRemoteController(remote);
	const browser = await auth.issueBrowserCookie(actor);
	const native = await auth.issueNativeBearer(actor);

	const callNew = (req: Request, activeRemote: HubRemoteRuntime | null) =>
		hubRouteShell(
			req,
			{ method: 'GET', methodError: 'method-denied', auth: 'session', env: auth.platformEnv, sessions: auth.sessions },
			({ actor: verified }) => {
				const linked = new URL(req.url).searchParams.get('linked') === '1';
				return remoteHostsData(activeRemote, verified!).computers(linked);
			}
		);

	// 1. Browser cookie + linked=1 -> 200, identical to old controller
	const linkedReq = () => new Request(`${ORIGIN}/api/remote/hosts?linked=1`, { headers: { cookie: browser.cookie } });
	await assertSameResponse(await oldController.handle(linkedReq(), actor), await callNew(linkedReq(), remote), 'linked=1 cookie');

	// 2. Native bearer + all -> 200
	const allReq = () => new Request(`${ORIGIN}/api/remote/hosts`, { headers: { authorization: native.authorization } });
	await assertSameResponse(await oldController.handle(allReq(), actor), await callNew(allReq(), remote), 'all bearer');

	// 3. Missing relay -> 503 remote-disabled
	const disabledRes = await callNew(linkedReq(), null);
	expect(disabledRes.status).toBe(503);
	expect(await disabledRes.json()).toEqual({ error: 'remote-disabled' });

	// 4. Revoked, expired, signed-out -> 401 session-required
	await auth.repository.revoke(native.record);
	expect((await callNew(allReq(), remote)).status).toBe(401);
	auth.advance(8 * 24 * 60 * 60 * 1000);
	expect((await callNew(linkedReq(), remote)).status).toBe(401);
	expect((await callNew(new Request(`${ORIGIN}/api/remote/hosts`), remote)).status).toBe(401);

	// 5. Non-GET method on GET-only shell -> 405 method-denied
	for (const method of ['DELETE', 'PUT', 'PATCH'] as const) {
		const res = await callNew(new Request(`${ORIGIN}/api/remote/hosts`, { method }), remote);
		expect(res.status, `${method} status`).toBe(405);
		expect(await res.json()).toEqual({ error: 'method-denied' });
	}
});
