import { expect, test } from 'vitest';
import { projectsData } from '../../src/lib/projects-sessions/projectsData';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { hubRouteResponse } from '../../src/utils/networking-security/hub-route-shell/hubRouteResponse';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { ORIGIN } from '../support/authFixture';
import { actor, project, projectionFixture } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

test('POST /api/projects parity: old catch-all vs hubRouteShell + projectsData.create (fake only)', async () => {
	const auth = await createRealSessionHarness();
	const makeRuntime = () => {
		const f = projectionFixture();
		return {
			projectOwnerId: actor.id,
			auth: {
				handle: async () => null,
				actor: async (req) => (await auth.sessions.resolve(req))?.actor ?? null
			},
			connect: () => ({ api: f.api, projection: f.projection })
		} satisfies HubApiRuntime;
	};
	const callNew = (req: Request, runtime: HubApiRuntime) =>
		hubRouteShell<Record<string, unknown>>(
			req,
			{ method: 'POST', methodError: 'method-denied', auth: 'session', readBody: 'json', env: auth.platformEnv, sessions: auth.sessions },
			async ({ actor: verified, body }) => {
				const created = await projectsData(runtime, verified!).create({
					name: String(body.name ?? ''),
					repositoryId: Number(body.repositoryId)
				});
				return hubRouteResponse(created, { status: 201 });
			}
		);

	const browser = await auth.issueBrowserCookie(actor);
	const native = await auth.issueNativeBearer(actor);
	const url = `${ORIGIN}/api/projects`;

	// 1. Valid create with browser cookie -> 201 (fake repo only, no real project created)
	const body = JSON.stringify({ name: 'Demo Project', repositoryId: project.sourceRepository.id });
	const postCookie = () =>
		new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: browser.cookie, origin: ORIGIN }, body });
	const oldCreated = await new HubApiController(makeRuntime()).handle(postCookie());
	const newCreated = await callNew(postCookie(), makeRuntime());
	expect(oldCreated.status).toBe(201);
	expect(newCreated.status).toBe(201);
	expect((await newCreated.json() as { name: string }).name).toBe((await oldCreated.json() as { name: string }).name);

	// 2. Valid create with native bearer -> 201
	const postBearer = () =>
		new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: native.authorization }, body });
	const oldNative = await new HubApiController(makeRuntime()).handle(postBearer());
	const newNative = await callNew(postBearer(), makeRuntime());
	expect(oldNative.status).toBe(201);
	expect(newNative.status).toBe(201);

	// 3. Invalid JSON / non-JSON body -> 400 invalid-input
	const badBody = () =>
		new Request(url, { method: 'POST', headers: { 'Content-Type': 'text/plain', cookie: browser.cookie, origin: ORIGIN }, body: 'nope' });
	await assertSameResponse(await new HubApiController(makeRuntime()).handle(badBody()), await callNew(badBody(), makeRuntime()), 'bad body');

	// 4. Foreign origin on browser write -> new route fails closed with 403 origin-denied
	const foreignPost = new Request(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', cookie: browser.cookie, origin: 'https://evil.example' },
		body
	});
	const foreignRes = await callNew(foreignPost, makeRuntime());
	expect(foreignRes.status).toBe(403);
	expect(await foreignRes.json()).toEqual({ error: 'origin-denied' });

	// 5. Revoked, expired, signed-out -> 401 session-required
	await auth.repository.revoke(native.record);
	await assertSameResponse(await new HubApiController(makeRuntime()).handle(postBearer()), await callNew(postBearer(), makeRuntime()), 'revoked POST');
	auth.advance(8 * 24 * 60 * 60 * 1000);
	await assertSameResponse(await new HubApiController(makeRuntime()).handle(postCookie()), await callNew(postCookie(), makeRuntime()), 'expired POST');
});
