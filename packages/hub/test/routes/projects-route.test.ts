import { expect, test } from 'vitest';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import * as legacyRoute from '../../src/routes/api/[...path]/+server';
import { handleListProjects } from '../../src/routes/api/projects/handleListProjects';
import * as projectsRoute from '../../src/routes/api/projects/+server';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { ORIGIN } from '../support/authFixture';
import { actor, outsider, project, projectionFixture } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

function makeEvent(request: Request, env: App.Platform['env']) {
	return { request, platform: { env } } as Parameters<typeof projectsRoute.GET>[0];
}

test('GET /api/projects matches old catch-all with real RequestSessionService, cookie, bearer, expired, revoked, foreign origin, and active rate limit', async () => {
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
	const callNew = (req: Request) =>
		handleListProjects(req, auth.platformEnv, {
			runtime,
			shell: { sessions: auth.sessions } // rateLimit stays ACTIVE (not disabled)
		});

	// 1. Browser cookie session -> 200, identical to old catch-all
	const browser = await auth.issueBrowserCookie(actor);
	const cookieReq = () =>
		new Request(`${ORIGIN}/api/projects`, { headers: { cookie: browser.cookie } });
	const oldCookie = await oldController.handle(cookieReq());
	const newCookie = await callNew(cookieReq());
	expect(newCookie.status).toBe(200);
	expect(newCookie.headers.get('cache-control')).toBe('no-store');
	expect(newCookie.headers.get('referrer-policy')).toBe('no-referrer');
	await assertSameResponse(oldCookie, newCookie, 'browser cookie GET');

	// 2. Native bearer token (iPhone app) -> 200, identical to old catch-all
	const native = await auth.issueNativeBearer(actor);
	const bearerReq = () =>
		new Request(`${ORIGIN}/api/projects`, { headers: { authorization: native.authorization } });
	await assertSameResponse(
		await oldController.handle(bearerReq()),
		await callNew(bearerReq()),
		'native bearer GET'
	);

	// 3. Foreign origin on GET -> same behaviour as before (200, GET is a safe method)
	const foreignGet = () =>
		new Request(`${ORIGIN}/api/projects`, {
			headers: { cookie: browser.cookie, origin: 'https://evil.example' }
		});
	const oldForeign = await oldController.handle(foreignGet());
	const newForeign = await callNew(foreignGet());
	expect(newForeign.status).toBe(200);
	await assertSameResponse(oldForeign, newForeign, 'foreign origin GET');

	// 4. Revoked session -> 401 session-required
	await auth.repository.revoke(native.record);
	const oldRevoked = await oldController.handle(bearerReq());
	const newRevoked = await callNew(bearerReq());
	expect(newRevoked.status).toBe(401);
	await assertSameResponse(oldRevoked, newRevoked, 'revoked session GET');

	// 5. Expired session -> 401 session-required
	auth.advance(8 * 24 * 60 * 60 * 1000);
	const oldExpired = await oldController.handle(cookieReq());
	const newExpired = await callNew(cookieReq());
	expect(newExpired.status).toBe(401);
	await assertSameResponse(oldExpired, newExpired, 'expired session GET');

	// 6. Signed out -> 401 session-required
	const anon = () => new Request(`${ORIGIN}/api/projects`);
	await assertSameResponse(
		await oldController.handle(anon()),
		await callNew(anon()),
		'signed-out GET'
	);

	// 7. Collaboration disabled: owner -> 200 [], outsider -> 503 collaboration-disabled
	const auth2 = await createRealSessionHarness();
	const ownerCookie = await auth2.issueBrowserCookie(actor);
	const outsiderCookie = await auth2.issueBrowserCookie(outsider);
	const ownerEnv = {
		...auth2.platformEnv,
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id
	} as App.Platform['env'];
	const ownerReq = new Request(`${ORIGIN}/api/projects`, {
		headers: { cookie: ownerCookie.cookie }
	});
	const ownerRes = await handleListProjects(ownerReq, ownerEnv, {
		shell: { sessions: auth2.sessions }
	});
	expect(ownerRes.status).toBe(200);
	expect(await ownerRes.json()).toEqual([]);

	const outsiderReq = new Request(`${ORIGIN}/api/projects`, {
		headers: { cookie: outsiderCookie.cookie }
	});
	const outsiderRes = await handleListProjects(outsiderReq, ownerEnv, {
		shell: { sessions: auth2.sessions }
	});
	expect(outsiderRes.status).toBe(503);
	expect(await outsiderRes.json()).toEqual({ error: 'collaboration-disabled' });
});

test('non-GET methods on /api/projects/+server.ts really execute and match [...path]/+server.ts', async () => {
	const auth = await createRealSessionHarness();
	const browser = await auth.issueBrowserCookie(actor);
	const env = auth.platformEnv;

	// POST signed out -> 401
	const postAnon = () =>
		new Request(`${ORIGIN}/api/projects`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', origin: ORIGIN },
			body: JSON.stringify({ name: 'Demo', repositoryId: 1 })
		});
	await assertSameResponse(
		await legacyRoute.POST(makeEvent(postAnon(), env)),
		await projectsRoute.POST(makeEvent(postAnon(), env)),
		'POST signed out'
	);

	// POST foreign origin with valid cookie -> same status/body as legacy (401 session-required)
	const postForeign = () =>
		new Request(`${ORIGIN}/api/projects`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				cookie: browser.cookie,
				origin: 'https://evil.example'
			},
			body: JSON.stringify({ name: 'Demo', repositoryId: 1 })
		});
	await assertSameResponse(
		await legacyRoute.POST(makeEvent(postForeign(), env)),
		await projectsRoute.POST(makeEvent(postForeign(), env)),
		'POST foreign origin'
	);

	// POST signed in same-origin -> same status/body as legacy (503 collaboration-disabled without repo config)
	const postSignedIn = () =>
		new Request(`${ORIGIN}/api/projects`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', cookie: browser.cookie, origin: ORIGIN },
			body: JSON.stringify({ name: 'Demo', repositoryId: project.sourceRepository.id })
		});
	await assertSameResponse(
		await legacyRoute.POST(makeEvent(postSignedIn(), env)),
		await projectsRoute.POST(makeEvent(postSignedIn(), env)),
		'POST signed in'
	);

	// DELETE, PUT, PATCH -> same status/body as legacy (405 method-denied when signed in, 401 when signed out)
	for (const method of ['DELETE', 'PUT', 'PATCH'] as const) {
		const mk = () =>
			new Request(`${ORIGIN}/api/projects`, {
				method,
				headers: { cookie: browser.cookie, origin: ORIGIN }
			});
		const oldRes = await legacyRoute[method](makeEvent(mk(), env));
		const newRes = await projectsRoute[method](makeEvent(mk(), env));
		await assertSameResponse(oldRes, newRes, `${method} /api/projects`);
	}
});
