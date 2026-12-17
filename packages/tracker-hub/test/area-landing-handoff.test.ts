import { expect, test } from 'vitest';
import { areaLandingFixture, repo } from './support/areaLandingFixture';
import type { Fixture } from './support/areaLandingFixture.types';

async function reply(response: Promise<Response>) {
	const res = await response;
	expect(res.status).toBe(200);
	return (await res.json()) as { allowed: boolean; generation: number };
}

function lease(f: Fixture, job: string) {
	return (action: string, generation: number, operation: string, cursor: number) =>
		reply(
			f.send('alpha', '/sync/job-fence', {
				job,
				action,
				generation,
				operation,
				cursor,
				db_id: 'mock-coordination',
				owner: '11111111-1111-4111-8111-111111111111'
			})
		);
}

test('MOCK claims fence excludes a live Mac, rejects a stale lease and protects reverse handoff', async () => {
	const f = await areaLandingFixture({ mock: true });
	const job = 'claims';
	const mac = lease(f, job);
	const other = lease(f, 'reviews');
	const claim = (extra = {}) =>
		f.send('beta', '/sync/area-claim', {
			id: 'beta',
			repo,
			token: 'manual:fixture',
			areas: ['a'],
			...extra
		});
	try {
		await reply(f.push('beta', 'beta', { status: 'open' }));
		await reply(f.owner(job, 'mac'));
		await reply(f.owner('reviews', 'mac'));
		expect((await other('acquire', 1, 'reviews', 1)).allowed).toBe(true);
		expect((await mac('acquire', 1, 'mac', 1)).allowed).toBe(true);
		expect((await claim()).status).toBe(503);
		expect((await reply(f.owner(job, 'worker', 2))).allowed).toBe(false);
		expect((await mac('release', 2, 'release', 1)).allowed).toBe(true);
		expect((await reply(f.owner(job, 'worker', 2))).allowed).toBe(true);
		const [late, active] = await Promise.all([mac('renew', 2, 'late', 1), reply(claim())]);
		expect([late.allowed, active.allowed]).toEqual([false, true]);
		await f.restart();
		expect((await reply(claim())).allowed).toBe(true);
		expect(
			await f.worker().query("SELECT count(*) AS n FROM item_notes WHERE item_id='beta'")
		).toEqual([{ n: 1 }]);
		expect((await reply(f.owner(job, 'mac', 3))).allowed).toBe(false);
		expect((await reply(claim({ mode: 'release' }))).allowed).toBe(true);
		expect((await other('renew', 2, 'still-active', 3)).allowed).toBe(true);
		expect((await reply(f.owner(job, 'mac', 3))).allowed).toBe(true);
		expect((await mac('acquire', 4, 'reverse', 3)).allowed).toBe(true);
		expect((await claim()).status).toBe(503);
	} finally {
		await f.stop();
	}
});

test('MOCK landing ownership cannot move until the signed writer reconciles', async () => {
	const f = await areaLandingFixture({ mock: true });
	const ticket = '00000000-0000-4000-8000-000000000001';
	const send = (action: string, extra = {}) =>
		f.send('beta', '/sync/landing', { repo, id: 'beta', pr: 1, ticket, action, ...extra });
	try {
		await reply(f.push('beta', 'beta', { status: 'open' }));
		const checked = f.git.check('beta');
		expect((await send('wait')).status).toBe(503);
		await reply(f.owner('landing', 'worker'));
		expect((await reply(send('record-receipt', checked))).allowed).toBe(true);
		expect((await reply(send('wait'))).allowed).toBe(true);
		expect((await reply(send('authorize', checked))).allowed).toBe(true);
		await f.restart();
		expect((await reply(f.owner('landing', 'mac', 1))).allowed).toBe(false);
		expect((await reply(send('release'))).allowed).toBe(true);
		expect((await reply(f.owner('landing', 'mac', 1))).allowed).toBe(true);
		expect((await send('wait')).status).toBe(503);
		expect((await lease(f, 'landing')('acquire', 2, 'reverse', 2)).allowed).toBe(true);
	} finally {
		await f.stop();
	}
});

test('MOCK checks from a prior Worker generation cannot authorize after handoff', async () => {
	const f = await areaLandingFixture({ mock: true });
	const candidate = f.git.check('beta');
	const send = (action: string) =>
		reply(
			f.send('beta', '/sync/landing', {
				repo,
				id: 'beta',
				pr: 1,
				ticket: '00000000-0000-4000-8000-000000000002',
				action,
				...candidate
			})
		);
	try {
		await reply(f.push('beta', 'beta', { status: 'open' }));
		await reply(f.owner('landing', 'worker'));
		expect((await send('record-receipt')).allowed).toBe(true);
		expect((await reply(f.owner('landing', 'mac', 1))).allowed).toBe(true);
		expect((await reply(f.owner('landing', 'worker', 2))).allowed).toBe(true);
		expect((await send('wait')).allowed).toBe(true);
		expect((await send('authorize')).allowed).toBe(false);
		expect((await send('record-receipt')).allowed).toBe(false);
	} finally {
		await f.stop();
	}
});

test('MOCK malformed or peer-spoofed input fails before a slot can be reserved', async () => {
	const f = await areaLandingFixture({ mock: true });
	try {
		await reply(f.owner('landing', 'worker'));
		const data = {
			repo,
			id: 'beta',
			pr: 1,
			ticket: '00000000-0000-4000-8000-000000000002',
			action: 'wait'
		};
		for (const bad of [
			{ ticket: 'invalid' },
			{ node: 'alpha' },
			{ pr: -1 },
			{ action: 'bad' },
			{ head: 'main' },
			{ base: null },
			{ tree: 1 },
			{ id: '' },
			{ mode: 'skip' },
			{ checkCount: 0 }
		]) {
			expect((await f.send('beta', '/sync/landing', { ...data, ...bad })).status).toBe(400);
		}
		await reply(f.owner('claims', 'worker'));
		const claim = { repo, id: 'beta', token: 'manual:fixture', areas: ['a'] };
		for (const bad of [
			{ attempt: 0 },
			{ node: 'alpha' },
			{ areas: ['/root'] },
			{ areas: [1] },
			{ areas: null },
			{ inferred: ['..'] },
			{ mode: 'take' }
		]) {
			expect((await f.send('beta', '/sync/area-claim', { ...claim, ...bad })).status).toBe(400);
		}
	} finally {
		await f.stop();
	}
});
