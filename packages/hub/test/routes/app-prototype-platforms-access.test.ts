import { expect, test } from 'vitest';
import { servePlatformsServer } from '../../src/lib/factories/PlatformsServerFactory.serve';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { resolveOwnerProject } from '../../src/routes/api/projects/[project]/ownerProjectScope';
import type { OwnerProjectBucket } from '../../src/routes/api/projects/[project]/ownerProjectScope.types';
import { homeRequest } from '../support/hubHomeFixture';
import { ORIGIN } from '../support/authFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

const STAMP = `0.1.5-${'a'.repeat(40)}.1700000000000`;
const EMPTY_BUCKET = {
	get: async () => null,
	put: async () => ({ etag: 'e1' }),
	list: async () => ({ objects: [], truncated: false })
} as unknown as OwnerProjectBucket;

function makePlatformsFixture() {
	const fixture = overviewFixture();
	const backendCalls: string[] = [];
	const localFetch = (async (input: Request) => {
		const url = new URL(input.url);
		backendCalls.push(`${input.method} ${url.pathname}`);
		const match = /^\/api\/projects\/([^/]+)\/platforms$/.exec(url.pathname);
		if (!match || input.method !== 'GET') return new Response(null, { status: 404 });
		const deps = fixture.homeDeps();
		return servePlatformsServer(
			input,
			'list',
			{
				ownerId: deps.ownerId,
				sessions: deps.sessions,
				resolveProject: (id) =>
					resolveOwnerProject(id, {
						bucket: EMPTY_BUCKET,
						ownerId: OWNER.id,
						config: { HARNESS_PUBLIC_ORIGIN: ORIGIN, HARNESS_ENVIRONMENT: 'production' },
						hubVersion: STAMP,
						now: deps.now
					})
			},
			{ project: decodeURIComponent(match[1]) }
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
				`?page=${page}&operation=platforms&arg.project=harness`,
				method === 'POST' ? { release: true } : undefined
			),
			{ ...fixture.homeDeps(), localFetch }
		);

	return { fixture, backendCalls, send };
}

async function expectDenied(res: Response) {
	expect(res.status).toBe(404);
	const text = await res.text();
	expect(text).not.toContain('platforms');
	expect(text).not.toContain('harness');
}

test('app and prototype platforms reads allow only the signed-in owner via page engine', async () => {
	const { fixture, backendCalls, send } = makePlatformsFixture();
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
		const data = (await ok.json()) as { projectId: string; platforms: Array<{ id: string }> };
		expect(data.projectId).toBe('harness');
		expect(data.platforms.length).toBeGreaterThan(0);
	}

	fixture.advance(365 * 24 * 60 * 60 * 1000);
	const callsBeforeExpired = backendCalls.length;
	for (const page of ['app', 'prototype'] as const) {
		await expectDenied(await send(page, 'GET', { cookie: ownerCookie }));
	}
	expect(backendCalls.length).toBe(callsBeforeExpired);
});
