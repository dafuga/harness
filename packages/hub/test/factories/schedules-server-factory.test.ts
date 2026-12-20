import { expect, test, vi } from 'vitest';
import { serveSchedules } from '../../src/lib/factories/SchedulesServerFactory';
import { storeHome } from '../../src/routes/api/hub-home/homeStore';
import { OTHER, OWNER, overviewFixture, overviewRequest } from '../support/trackerOverviewFixture';
import { payload } from '../support/hubHomeFixture';

function request(auth: { cookie?: string; bearer?: string }, query = '', method = 'GET') {
	const base = overviewRequest('GET', auth);
	return new Request(new URL('/api/schedules' + query, base.url), {
		headers: base.headers,
		method
	});
}

test('rejects unauthenticated, foreign, restricted and ambiguous reads before storage', async () => {
	const f = overviewFixture();
	const read = vi.spyOn(f.bucket, 'get');
	const owner = { cookie: await f.browser() };
	for (const req of [
		request({}),
		request({ cookie: await f.browser(OTHER) }),
		request({ bearer: await f.native(OWNER, 'project:synthetic') }),
		request(owner, '?scope=work&scope=both'),
		request(owner, '?scope=unknown'),
		request(owner, '', 'POST')
	]) {
		const response = await serveSchedules(req, f.homeDeps());
		expect(response.status).toBe(404);
		expect(response.headers.get('cache-control')).toContain('no-store');
	}
	expect(read).not.toHaveBeenCalled();
});

test('scopes the published view and distinguishes missing data from empty schedules', async () => {
	const f = overviewFixture();
	const deps = f.homeDeps();
	const owner = { cookie: await f.browser() };
	expect((await serveSchedules(request(owner), deps)).status).toBe(503);
	const at = new Date(deps.now).toISOString();
	const personal = { itemId: 'personal', title: 'Lunch', at, updatedAt: at, repeats: null };
	const work = { ...personal, itemId: 'work', group: 'work' as const };
	const job = {
		id: 'job',
		title: 'Report',
		at,
		agent: null,
		machine: null,
		source: 'tracker' as const,
		recurring: true,
		paused: true
	};
	const late = { ...job, id: 'late', paused: false };
	const home = {
		...payload,
		agents: [],
		overdue: [late, { ...late, id: 'once-late', recurring: false }],
		scheduled: [job, { ...job, id: 'once', recurring: false }]
	};
	await storeHome(deps.bucket!, OWNER.id, home, deps.now);
	expect(await (await serveSchedules(request(owner), deps)).json()).toEqual({
		reminders: null,
		jobs: [job, late]
	});
	await storeHome(deps.bucket!, OWNER.id, { ...home, reminders: [personal, work] }, deps.now);
	const read = async (scope: string) =>
		(await serveSchedules(request({ bearer: await f.native() }, '?scope=' + scope), deps)).json();
	expect(await read('personal')).toEqual({ reminders: [personal], jobs: [] });
	expect(await read('work')).toEqual({ reminders: [work], jobs: [job, late] });
});
