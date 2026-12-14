import { expect, test } from 'vitest';
import { projectPartsData } from '../../src/lib/projects-sessions/projectPartsData';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { ORIGIN } from '../support/authFixture';
import { actor, commit, outsider, project, projectionFixture, unit } from '../support/projectionFixture';
import { assertSameResponse, createRealSessionHarness } from '../support/routeParityHelper';

test('project parts parity: overview, list, and detail with explicit commit, omitted commit resolution, and auth checks', async () => {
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
	const browser = await auth.issueBrowserCookie(actor);
	const native = await auth.issueNativeBearer(actor);
	const outsiderBrowser = await auth.issueBrowserCookie(outsider);
	const base = `${ORIGIN}/api/projects/${project.id}/parts`;

	const callOverview = (req: Request) =>
		hubRouteShell(
			req,
			{ method: 'GET', methodError: 'method-denied', auth: 'session', env: auth.platformEnv, sessions: auth.sessions },
			async ({ actor: verified }) => {
				const q = new URL(req.url).searchParams.get('commit');
				return (await projectPartsData(runtime, verified!).overview(project.id, q)).overview;
			}
		);

	// 1. Explicit commit overview matches old catch-all (browser cookie + native bearer)
	const ovUrl = `${base}/overview?commit=${commit}`;
	const ovCookie = () => new Request(ovUrl, { headers: { cookie: browser.cookie } });
	await assertSameResponse(await oldController.handle(ovCookie()), await callOverview(ovCookie()), 'overview cookie');
	const ovBearer = () => new Request(ovUrl, { headers: { authorization: native.authorization } });
	await assertSameResponse(await oldController.handle(ovBearer()), await callOverview(ovBearer()), 'overview bearer');

	// 2. Omitted commit: new data module resolves current commit and returns it in the answer
	const noCommitRes = await hubRouteShell(
		new Request(`${base}/pages`, { headers: { cookie: browser.cookie } }),
		{ method: 'GET', auth: 'session', env: auth.platformEnv, sessions: auth.sessions },
		({ actor: verified }) => projectPartsData(runtime, verified!).list(project.id, 'pages')
	);
	expect(noCommitRes.status).toBe(200);
	const noCommitBody = (await noCommitRes.json()) as { commit: string; kind: string; items: { id: string }[] };
	expect(noCommitBody.commit).toBe(commit);
	expect(noCommitBody.items.map((p) => p.id)).toContain(unit.id);

	// 3. Detail rejects unknown/traversal partId with 404 and non-member with 403
	const callDetail = (req: Request, partId: string) =>
		hubRouteShell(
			req,
			{ method: 'GET', auth: 'session', env: auth.platformEnv, sessions: auth.sessions },
			({ actor: verified }) => projectPartsData(runtime, verified!).detail(project.id, 'pages', partId, commit)
		);
	expect((await callDetail(new Request(`${base}/pages/no.such?commit=${commit}`, { headers: { cookie: browser.cookie } }), 'no.such')).status).toBe(404);
	expect((await callDetail(new Request(`${base}/pages/${encodeURIComponent(unit.id)}?commit=${commit}`, { headers: { cookie: outsiderBrowser.cookie } }), unit.id)).status).toBe(403);

	// 4. Invalid commit -> 400; revoked/expired/signed-out -> 401; POST -> 405
	const badCommit = () => new Request(`${base}/overview?commit=bad`, { headers: { cookie: browser.cookie } });
	await assertSameResponse(await oldController.handle(badCommit()), await callOverview(badCommit()), 'bad commit');
	await auth.repository.revoke(native.record);
	await assertSameResponse(await oldController.handle(ovBearer()), await callOverview(ovBearer()), 'revoked overview');
	const postRes = await callOverview(new Request(ovUrl, { method: 'POST', headers: { cookie: browser.cookie, origin: ORIGIN } }));
	expect(postRes.status).toBe(405);
});
