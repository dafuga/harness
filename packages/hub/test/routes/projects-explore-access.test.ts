import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { expect, test } from 'vitest';
import { serveExploreParts } from '../../src/lib/factories/PartsServerFactory.explore';
import type { LiveProjectPartsSnapshot } from '../../src/lib/explorer/readLiveProjectParts.types';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { homeRequest } from '../support/hubHomeFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

const ownerExploreAccess = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native' }]
});

const HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

function makeExploreFixture() {
	const fixture = overviewFixture();
	const backendCalls: string[] = [];
	const localFetch = (async (input: Request) => {
		const url = new URL(input.url);
		backendCalls.push(`${input.method} ${url.pathname}`);
		if (url.pathname !== '/api/explore' || input.method !== 'GET') {
			return new Response(null, { status: 404, headers: HEADERS });
		}
		const deps = fixture.homeDeps();
		const session = await deps.sessions?.resolve(input);
		if (!ownerExploreAccess(session, deps.ownerId ?? '').allowed) {
			return new Response(null, { status: 404, headers: HEADERS });
		}
		return serveExploreParts();
	}) as unknown as typeof fetch;

	const send = (method: 'GET' | 'POST', auth: { cookie?: string; bearer?: string }) =>
		serveHubHome(
			homeRequest(
				method,
				auth,
				'?page=projects&operation=explore',
				method === 'POST' ? { write: true } : undefined
			),
			{ ...fixture.homeDeps(), localFetch }
		);

	return { fixture, backendCalls, send };
}

async function expectDenied(res: Response) {
	expect(res.status).toBe(404);
	const text = await res.text();
	expect(text).not.toContain('check-access');
	expect(text).not.toContain('sharedModules');
	expect(text).not.toContain('ProjectsPage');
}

test('projects explore read allows only the signed-in owner via page engine', async () => {
	const { fixture, backendCalls, send } = makeExploreFixture();
	const ownerCookie = await fixture.browser(OWNER);
	const otherCookie = await fixture.browser(OTHER);
	const ownerBearer = await fixture.native(OWNER);

	// No session, native bearer, and POST write attempt are rejected before reaching backend.
	await expectDenied(await send('GET', {}));
	await expectDenied(await send('GET', { bearer: ownerBearer }));
	await expectDenied(await send('POST', { cookie: ownerCookie }));
	expect(backendCalls).toEqual([]);

	// Another signed-in person gets nothing.
	await expectDenied(await send('GET', { cookie: otherCookie }));

	// Signed-in owner gets the full live catalog with private, no-store caching.
	const ok = await send('GET', { cookie: ownerCookie });
	expect(ok.status).toBe(200);
	expect(ok.headers.get('cache-control')).toBe('private, no-store');
	const data = (await ok.json()) as LiveProjectPartsSnapshot;
	expect(data.project).toBe('Harness');
	expect(data.summary?.components).toBe(data.counts.components);
	expect(data.summary?.sharedModules).toBeGreaterThan(0);
	expect(data.summary?.usedOnMultiplePages).toBeGreaterThan(0);
	expect(data.summary?.totalModules).toBeNull();
	expect(data.modules?.shared.length).toBeGreaterThan(0);
	expect(data.code?.length).toBeGreaterThan(0);

	// Expired owner session gets nothing and does not reach the backend.
	fixture.advance(365 * 24 * 60 * 60 * 1000);
	const callsBeforeExpired = backendCalls.length;
	await expectDenied(await send('GET', { cookie: ownerCookie }));
	expect(backendCalls.length).toBe(callsBeforeExpired);
});
