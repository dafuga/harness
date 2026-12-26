import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { homeRequest } from '../support/hubHomeFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

const ownerBuiltAccess = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native' }]
});

const HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

function makeBuiltFixture() {
	const fixture = overviewFixture();
	const backendCalls: string[] = [];
	const localFetch = (async (input: Request) => {
		const url = new URL(input.url);
		backendCalls.push(`${input.method} ${url.pathname}`);
		const match = /^\/api\/explore\/built\/([^/]+)$/.exec(url.pathname);
		if (!match || input.method !== 'GET')
			return new Response(null, { status: 404, headers: HEADERS });
		const deps = fixture.homeDeps();
		const session = await deps.sessions?.resolve(input);
		if (!ownerBuiltAccess(session, deps.ownerId ?? '').allowed) {
			return new Response(null, { status: 404, headers: HEADERS });
		}
		return Response.json(
			{
				project: decodeURIComponent(match[1]),
				commit: 'a862e79',
				branch: 'main',
				totalParts: 2,
				builtParts: 2,
				connectedParts: 2,
				notConnectedParts: 0,
				percentBuilt: 100,
				matchPercent: 98,
				parts: []
			},
			{ headers: HEADERS }
		);
	}) as unknown as typeof fetch;

	const send = (
		page: 'app' | 'prototype',
		method: 'GET' | 'POST',
		auth: { cookie?: string; bearer?: string }
	) =>
		serveHubHome(
			homeRequest(
				method,
				auth,
				`?page=${page}&operation=built&arg.project=harness`,
				method === 'POST' ? { trigger: true } : undefined
			),
			{ ...fixture.homeDeps(), localFetch }
		);

	return { fixture, backendCalls, send };
}

async function expectDenied(res: Response) {
	expect(res.status).toBe(404);
	const text = await res.text();
	expect(text).not.toContain('a862e79');
	expect(text).not.toContain('percentBuilt');
}

test('app and prototype built reads allow only the signed-in owner via page engine', async () => {
	const { fixture, backendCalls, send } = makeBuiltFixture();
	const ownerCookie = await fixture.browser(OWNER);
	const otherCookie = await fixture.browser(OTHER);
	const ownerBearer = await fixture.native(OWNER);

	for (const page of ['app', 'prototype'] as const) {
		await expectDenied(await send(page, 'GET', {}));
		await expectDenied(await send(page, 'GET', { bearer: ownerBearer }));
		await expectDenied(await send(page, 'POST', { cookie: ownerCookie }));
	}
	expect(backendCalls).toEqual([]);

	for (const page of ['app', 'prototype'] as const) {
		await expectDenied(await send(page, 'GET', { cookie: otherCookie }));

		const ok = await send(page, 'GET', { cookie: ownerCookie });
		expect(ok.status).toBe(200);
		expect(ok.headers.get('cache-control')).toBe('private, no-store');
		const data = (await ok.json()) as { project: string; commit: string; percentBuilt: number };
		expect(data.project).toBe('harness');
		expect(data.commit).toBe('a862e79');
		expect(data.percentBuilt).toBe(100);
	}

	fixture.advance(365 * 24 * 60 * 60 * 1000);
	const callsBeforeExpired = backendCalls.length;
	for (const page of ['app', 'prototype'] as const) {
		await expectDenied(await send(page, 'GET', { cookie: ownerCookie }));
	}
	expect(backendCalls.length).toBe(callsBeforeExpired);
});
