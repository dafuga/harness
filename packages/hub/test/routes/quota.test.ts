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
			rows: [{ provider: 'codex', weekly: 45, session: null }]
		});
		expect(JSON.stringify(data)).not.toContain('private-');
	}
});
