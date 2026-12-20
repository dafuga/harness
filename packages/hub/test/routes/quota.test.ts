import { expect, test, vi } from 'vitest';
import { serveQuota } from '../../src/lib/factories/QuotaServerFactory';
import { OTHER, OWNER, overviewFixture, overviewRequest } from '../support/trackerOverviewFixture';
import { payload } from '../support/hubHomeFixture';
import { storeHome } from '../../src/routes/api/hub-home/homeStore';

function request(auth: { cookie?: string; bearer?: string }) {
	const overview = overviewRequest('GET', auth);
	return new Request(new URL('/api/quota', overview.url), { headers: overview.headers });
}

test('anonymous, other-account and project-only callers cannot read any quota snapshots', async () => {
	const f = overviewFixture();
	const read = vi.spyOn(f.bucket, 'get');
	for (const auth of [
		{},
		{ cookie: await f.browser(OTHER) },
		{ bearer: await f.native(OWNER, 'project:synthetic') }
	]) {
		const response = await serveQuota(request(auth), f.homeDeps());
		expect(response.status).toBe(404);
		expect(response.headers.get('cache-control')).toContain('no-store');
	}
	expect(read).not.toHaveBeenCalled();
});

test('an owner sees only measured headroom and reset data from the published snapshot', async () => {
	const f = overviewFixture();
	const deps = f.homeDeps();
	const readAt = new Date(deps.now).toISOString();
	const sub = {
		id: 'private-sub-id',
		provider: 'codex' as const,
		readAt,
		plan: null,
		account: 'private-name',
		history: [],
		agents: [],
		credits: 'private-credits',
		limits: [{ id: 'weekly', label: 'Weekly', left: 45, resetsAt: null }]
	};
	await storeHome(
		deps.bucket!,
		OWNER.id,
		{ ...payload, agents: [], providers: { routines: [], quota: [sub] } },
		deps.now
	);
	for (const auth of [{ cookie: await f.browser() }, { bearer: await f.native() }]) {
		const response = await serveQuota(request(auth), deps);
		expect(response.status).toBe(200);
		const data = await response.json();
		expect(data).toMatchObject({
			left: 45,
			rows: [{ provider: 'codex', status: 'available', weekly: 45, session: null }],
			missing: ['claude', 'gemini', 'meta'],
			available: [{ provider: 'codex', status: 'available', weekly: 45, session: null }],
			stale: [],
			notMeasured: [
				{ provider: 'claude', status: 'not-measured', weekly: null, session: null },
				{ provider: 'gemini', status: 'not-measured', weekly: null, session: null },
				{ provider: 'meta', status: 'not-measured', weekly: null, session: null }
			]
		});
		expect(JSON.stringify(data)).not.toContain('private-');
	}
});

function quotaSub(provider: 'claude' | 'codex' | 'gemini', readAt: string, left: number | null) {
	return {
		id: `sub-${provider}`,
		provider,
		readAt,
		plan: null,
		account: `private-${provider}`,
		history: [],
		agents: [],
		credits: null,
		limits: left === null ? [] : [{ id: 'weekly', label: 'Weekly', left, resetsAt: null }]
	};
}

test('available, stale, unmeasured and missing providers are served separately', async () => {
	const f = overviewFixture();
	const deps = f.homeDeps();
	const fresh = new Date(deps.now).toISOString();
	const old = new Date(deps.now - 3_600_001).toISOString();
	await storeHome(
		deps.bucket!,
		OWNER.id,
		{
			...payload,
			agents: [],
			providers: {
				routines: [],
				quota: [
					quotaSub('codex', fresh, 50),
					quotaSub('claude', old, 80),
					quotaSub('gemini', fresh, null)
				]
			}
		},
		deps.now
	);
	const response = await serveQuota(request({ cookie: await f.browser() }), deps);
	expect(response.status).toBe(200);
	const data = await response.json();
	expect(data).toMatchObject({
		left: 50,
		missing: ['meta'],
		available: [{ provider: 'codex', status: 'available', weekly: 50 }],
		stale: [{ provider: 'claude', status: 'stale', stale: true, weekly: null }],
		notMeasured: [
			{ provider: 'gemini', status: 'not-measured', stale: false, weekly: null },
			{ provider: 'meta', status: 'not-measured', stale: false, weekly: null }
		]
	});
	expect(JSON.stringify(data)).not.toContain('private-');
});

const allNotMeasured = {
	left: null,
	missing: ['claude', 'codex', 'gemini', 'meta'],
	available: [],
	stale: [],
	notMeasured: [
		{ provider: 'claude', status: 'not-measured' },
		{ provider: 'codex', status: 'not-measured' },
		{ provider: 'gemini', status: 'not-measured' },
		{ provider: 'meta', status: 'not-measured' }
	]
};

test('missing snapshot and upstream-rejected meta payload explicitly report all providers not measured', async () => {
	const f = overviewFixture();
	const deps = f.homeDeps();
	const empty = await serveQuota(request({ cookie: await f.browser() }), deps);
	expect(empty.status).toBe(200);
	expect(await empty.json()).toMatchObject(allNotMeasured);

	const meta = {
		...quotaSub('codex', new Date(deps.now).toISOString(), 70),
		provider: 'meta' as 'codex',
		account: 'private-meta'
	};
	await storeHome(
		deps.bucket!,
		OWNER.id,
		{ ...payload, agents: [], providers: { routines: [], quota: [meta] } },
		deps.now
	);
	const rejected = await serveQuota(request({ cookie: await f.browser() }), deps);
	expect(rejected.status).toBe(200);
	const data = await rejected.json();
	expect(data).toMatchObject(allNotMeasured);
	expect(JSON.stringify(data)).not.toContain('private-');
});
