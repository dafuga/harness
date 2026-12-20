import { expect, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import {
	computersGateway,
	serveComputerMode,
	serveComputers
} from '../../src/lib/factories/ComputersServerFactory';
import type { ComputersServerDeps } from '../../src/lib/factories/ComputersServerFactory.types';
import { GET as routeGet } from '../../src/routes/api/computers/+server';
import { POST as routePost } from '../../src/routes/api/computers/[id]/mode/+server';
import { OTHER, OWNER, overviewFixture, overviewRequest } from '../support/trackerOverviewFixture';

const secret = 'synthetic-computers-gateway-secret-32b';
const gateway = {
	origin: 'https://tracker.example.test',
	node: 'hub-owner',
	key: secret,
	access: { id: 'cf-id', secret: 'cf-secret' }
};
const modeBody = { mode: 'drain', project: 'harness', revision: 2, requestId: 'req-42' };
const sampleRow = {
	id: 'primary',
	project: 'harness',
	status: 'online',
	mode: 'active',
	revision: 2,
	online: true,
	lastSeenAt: 1797762855000,
	load: { cpu: 22, memory: 48, disk: 31 },
	activeAgents: 1,
	activeTests: 1,
	testSlots: { used: 1, limit: 4 },
	testParts: [{ id: 'hub:unit', role: 'runner', status: 'running' }],
	timersOwned: ['starts']
};
const modeOk = {
	ok: true,
	computerId: 'primary',
	project: 'harness',
	mode: 'draining',
	previousMode: 'active',
	revision: 3,
	idempotentReplay: false,
	acceptedForDelivery: true,
	requestId: 'req-42'
};

function makeDeps(
	f: ReturnType<typeof overviewFixture>,
	fetcher: typeof fetch,
	overrides: Partial<ComputersServerDeps> = {}
): ComputersServerDeps {
	const base = f.homeDeps();
	return {
		ownerId: OWNER.id,
		sessions: base.sessions,
		gateway,
		now: base.now,
		fetcher,
		...overrides
	};
}

function listReq(auth: { cookie?: string; bearer?: string }, query = '', method = 'GET') {
	const base = overviewRequest('GET', auth);
	return new Request(new URL('/api/computers' + query, base.url), {
		method,
		headers: base.headers
	});
}

function modeReq(
	auth: { cookie?: string; bearer?: string },
	body: unknown,
	contentType = 'application/json'
) {
	const base = overviewRequest('POST', auth);
	const headers = new Headers(base.headers);
	headers.set('content-type', contentType);
	return new Request(new URL('/api/computers/primary/mode', base.url), {
		method: 'POST',
		headers,
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
}

function signedVerifier(now: number): typeof fetch {
	const auth = new TrackerSyncAuthService(secret);
	return vi.fn<typeof fetch>(async (target, init) => {
		const url = new URL(String(target));
		const headers = new Headers(init?.headers);
		const body = typeof init?.body === 'string' ? init.body : undefined;
		expect(headers.get('x-tracker-node')).toBe('hub-owner');
		expect(headers.get('CF-Access-Client-Id')).toBe('cf-id');
		expect(headers.get('CF-Access-Client-Secret')).toBe('cf-secret');
		const req = { method: init?.method ?? 'GET', pathAndQuery: url.pathname + url.search, body };
		expect(auth.verify(req, headers.get('authorization') ?? undefined, now)).toBe(true);
		return url.pathname === '/api/computers'
			? Response.json({ ok: true, computers: [sampleRow] })
			: Response.json(modeOk);
	});
}

test('computersGateway validates strict HTTPS binding and rejects unsafe configs', () => {
	expect(computersGateway(JSON.stringify(gateway))).toEqual(gateway);
	for (const bad of [
		undefined,
		'{',
		JSON.stringify({ ...gateway, origin: 'http://tracker.example.test' }),
		JSON.stringify({ ...gateway, origin: 'https://user:pass@tracker.example.test' }),
		JSON.stringify({ ...gateway, origin: 'https://tracker.example.test/sub' }),
		JSON.stringify({ ...gateway, node: 'BAD NODE' }),
		JSON.stringify({ ...gateway, key: 'short' }),
		JSON.stringify({ ...gateway, extra: true })
	]) {
		expect(computersGateway(bad)).toBeNull();
	}
});

function scopedDeps(f: ReturnType<typeof overviewFixture>, fetcher: typeof fetch) {
	const now = f.homeDeps().now;
	return makeDeps(f, fetcher, {
		sessions: {
			resolve: async () => ({
				kind: 'native',
				resource: 'project:synthetic',
				idHash: 'fixture',
				parentHash: null,
				revokedAt: null,
				createdAt: now,
				expiresAt: now + 1000,
				actor: OWNER
			})
		}
	});
}

test('auth and input guards reject unauthorized and spoofed requests before upstream fetch', async () => {
	const f = overviewFixture();
	const fetcher = vi.fn<typeof fetch>();
	const deps = makeDeps(f, fetcher);
	const owner = { cookie: await f.browser() };
	const other = { cookie: await f.browser(OTHER) };
	const badScope = { bearer: await f.native(OWNER, 'project:synthetic') };
	const cases = [
		[serveComputers(listReq(owner), { ...deps, ownerId: '' }), 404],
		[serveComputers(listReq({}), deps), 401],
		[serveComputers(listReq(other), deps), 403],
		[serveComputers(listReq(badScope), deps), 401],
		[serveComputers(listReq(owner), scopedDeps(f, fetcher)), 403],
		[serveComputers(listReq(owner, '?project=a&project=b'), deps), 400],
		[serveComputers(listReq(owner, '?extra=1'), deps), 400],
		[serveComputerMode(modeReq(owner, { ...modeBody, actor: 'spoof' }), 'primary', deps), 400],
		[serveComputerMode(modeReq(owner, '{}', 'text/plain'), 'primary', deps), 415],
		[serveComputers(listReq(owner), { ...deps, gateway: null }), 503]
	] as const;
	for (const [pending, status] of cases) expect((await pending).status).toBe(status);
	expect(fetcher).not.toHaveBeenCalled();
});

test('signed GET and POST verify TrackerHMAC, CF Access headers, and route exports', async () => {
	const f = overviewFixture();
	const fetcher = signedVerifier(f.homeDeps().now);
	const nativeOwner = { bearer: await f.native(OWNER, 'projects') };
	const listRes = await serveComputers(
		listReq(nativeOwner, '?project=harness'),
		makeDeps(f, fetcher)
	);
	expect(listRes.status).toBe(200);
	expect(listRes.headers.get('cache-control')).toContain('no-store');
	expect(await listRes.json()).toEqual({ ok: true, computers: [sampleRow] });
	const postRes = await serveComputerMode(
		modeReq(nativeOwner, modeBody),
		'primary',
		makeDeps(f, fetcher)
	);
	expect(postRes.status).toBe(200);
	expect(await postRes.json()).toMatchObject({ ok: true, mode: 'draining', revision: 3 });
	expect(typeof routeGet).toBe('function');
	expect(typeof routePost).toBe('function');
});

test('readback mismatch fails closed and upstream 409 conflict forwards with no-store', async () => {
	const f = overviewFixture();
	const nativeOwner = { bearer: await f.native(OWNER, 'projects') };
	const mismatchFetch = vi.fn<typeof fetch>(async () =>
		Response.json({ ...modeOk, computerId: 'other' })
	);
	const mismatchRes = await serveComputerMode(
		modeReq(nativeOwner, modeBody),
		'primary',
		makeDeps(f, mismatchFetch)
	);
	expect(mismatchRes.status).toBe(503);
	expect(await mismatchRes.json()).toMatchObject({ ok: false, code: 'PAUSE_NOT_DELIVERED' });
	const conflict = {
		ok: false,
		code: 'REVISION_CONFLICT',
		error: 'stale',
		mode: 'paused',
		revision: 5
	};
	const conflictFetch = vi.fn<typeof fetch>(async () => Response.json(conflict, { status: 409 }));
	const conflictRes = await serveComputerMode(
		modeReq(nativeOwner, modeBody),
		'primary',
		makeDeps(f, conflictFetch)
	);
	expect(conflictRes.status).toBe(409);
	expect(conflictRes.headers.get('cache-control')).toContain('no-store');
	expect(await conflictRes.json()).toEqual(conflict);
});
