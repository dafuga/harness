import { expect, test } from 'vitest';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { personalScopeData } from '../../src/lib/projects-sessions/personalScopeData';
import { servePersonal } from '../../src/routes/api/hub-personal/personalApiHandlers';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import { ORIGIN } from '../support/authFixture';
import { actor, outsider } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

test('POST /api/hub-personal set-scope parity: old servePersonal vs hubRouteShell + personalScopeData', async () => {
	const auth = await createRealSessionHarness();
	const ownerEnv = {
		...auth.platformEnv,
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id
	} as App.Platform['env'];
	const browser = await auth.issueBrowserCookie(actor);
	const outsiderBrowser = await auth.issueBrowserCookie(outsider);
	const url = `${ORIGIN}/api/hub-personal`;

	const callOld = (req: Request, store: PersonalMockStore | null) =>
		servePersonal(req, { sessions: auth.sessions, ownerId: actor.id, store });
	const callNew = (req: Request, store: PersonalMockStore | null) =>
		hubRouteShell<Record<string, unknown>>(
			req,
			{ method: 'POST', auth: 'owner', readBody: 'json', headers: 'private', env: ownerEnv, sessions: auth.sessions },
			async ({ body }) => personalScopeData(store).setScope(String(body.scope ?? ''))
		);

	// 1. Valid scope update (owner, same-origin) -> 200 { scope }, private no-store header
	const storeOld = new PersonalMockStore();
	const storeNew = new PersonalMockStore();
	const mkPost = (scope: string, headers: Record<string, string>) =>
		new Request(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...headers },
			body: JSON.stringify({ action: 'set-scope', scope })
		});
	const okHeaders = { cookie: browser.cookie, origin: ORIGIN };
	const oldOk = await callOld(mkPost('personal', okHeaders), storeOld);
	const newOk = await callNew(mkPost('personal', okHeaders), storeNew);
	expect(newOk.status).toBe(200);
	expect(newOk.headers.get('cache-control')).toBe('private, no-store');
	await assertSameResponse(oldOk, newOk, 'set-scope personal');

	// 2. Store unavailable -> 503 personal-unavailable
	await assertSameResponse(
		await callOld(mkPost('work', okHeaders), null),
		await callNew(mkPost('work', okHeaders), null),
		'store unavailable'
	);

	// 3. Invalid scope -> 400
	expect((await callNew(mkPost('invalid', okHeaders), storeNew)).status).toBe(400);

	// 4. Non-owner -> 403 forbidden
	const nonOwnerHeaders = { cookie: outsiderBrowser.cookie, origin: ORIGIN };
	await assertSameResponse(
		await callOld(mkPost('work', nonOwnerHeaders), storeOld),
		await callNew(mkPost('work', nonOwnerHeaders), storeNew),
		'non-owner forbidden'
	);

	// 5. Foreign origin on write -> 403 origin-denied
	const foreignRes = await callNew(
		mkPost('work', { cookie: browser.cookie, origin: 'https://evil.example' }),
		storeNew
	);
	expect(foreignRes.status).toBe(403);
	expect(await foreignRes.json()).toEqual({ error: 'origin-denied' });

	// 6. Signed out / expired -> 401
	expect((await callNew(mkPost('work', { origin: ORIGIN }), storeNew)).status).toBe(401);
	auth.advance(8 * 24 * 60 * 60 * 1000);
	expect((await callNew(mkPost('work', okHeaders), storeNew)).status).toBe(401);
});
