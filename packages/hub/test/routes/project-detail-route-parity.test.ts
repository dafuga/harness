import { expect, test } from 'vitest';
import { projectsData } from '../../src/lib/projects-sessions/projectsData';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { ORIGIN } from '../support/authFixture';
import { actor, outsider, project, projectionFixture } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

test('GET /api/projects/:id parity: old catch-all vs hubRouteShell + projectsData.read', async () => {
	const auth = await createRealSessionHarness();
	const f = projectionFixture();
	const runtime: HubApiRuntime = {
		projectOwnerId: actor.id,
		auth: {
			handle: async () => null,
			actor: async (req) => (await auth.sessions.resolve(req))?.actor ?? null
		},
		connect: () => ({ api: f.api, projection: f.projection })
	};
	const oldController = new HubApiController(runtime);
	const callNew = (req: Request, projectId: string) =>
		hubRouteShell(
			req,
			{ method: 'GET', methodError: 'method-denied', auth: 'session', env: auth.platformEnv, sessions: auth.sessions },
			({ actor: verified }) => projectsData(runtime, verified!).read(projectId)
		);

	const browser = await auth.issueBrowserCookie(actor);
	const native = await auth.issueNativeBearer(actor);
	const outsiderBrowser = await auth.issueBrowserCookie(outsider);
	const url = `${ORIGIN}/api/projects/${project.id}`;

	// 1. Browser cookie -> 200 with executionAvailable
	const cookieReq = () => new Request(url, { headers: { cookie: browser.cookie } });
	await assertSameResponse(await oldController.handle(cookieReq()), await callNew(cookieReq(), project.id), 'cookie GET :id');

	// 2. Native bearer -> 200
	const bearerReq = () => new Request(url, { headers: { authorization: native.authorization } });
	await assertSameResponse(await oldController.handle(bearerReq()), await callNew(bearerReq(), project.id), 'bearer GET :id');

	// 3. Foreign origin on GET -> 200 (safe method)
	const foreignGet = () => new Request(url, { headers: { cookie: browser.cookie, origin: 'https://evil.example' } });
	await assertSameResponse(await oldController.handle(foreignGet()), await callNew(foreignGet(), project.id), 'foreign GET :id');

	// 4. Invalid UUID -> 400 invalid-input
	const badUrl = `${ORIGIN}/api/projects/not-a-uuid`;
	const badReq = () => new Request(badUrl, { headers: { cookie: browser.cookie } });
	await assertSameResponse(await oldController.handle(badReq()), await callNew(badReq(), 'not-a-uuid'), 'invalid UUID');

	// 5. Outsider -> 403 forbidden
	const outsiderReq = () => new Request(url, { headers: { cookie: outsiderBrowser.cookie } });
	await assertSameResponse(await oldController.handle(outsiderReq()), await callNew(outsiderReq(), project.id), 'outsider GET :id');

	// 6. Revoked, expired, and signed-out -> 401 session-required
	await auth.repository.revoke(native.record);
	await assertSameResponse(await oldController.handle(bearerReq()), await callNew(bearerReq(), project.id), 'revoked GET :id');
	auth.advance(8 * 24 * 60 * 60 * 1000);
	await assertSameResponse(await oldController.handle(cookieReq()), await callNew(cookieReq(), project.id), 'expired GET :id');
	const anonReq = () => new Request(url);
	await assertSameResponse(await oldController.handle(anonReq()), await callNew(anonReq(), project.id), 'signed-out GET :id');

	// 7. Non-GET methods on /api/projects/:id -> 405 method-denied
	for (const method of ['DELETE', 'PUT', 'PATCH'] as const) {
		const req = new Request(url, { method, headers: { cookie: browser.cookie, origin: ORIGIN } });
		const res = await callNew(req, project.id);
		expect(res.status, `${method} status`).toBe(405);
		expect(await res.json()).toEqual({ error: 'method-denied' });
	}
});
