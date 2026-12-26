import { expect, test, vi } from 'vitest';
import { areaLandingFixture, repo } from './support/areaLandingFixture';

import type { Fixture, Peer } from './support/areaLandingFixture.types';
async function result(response: Promise<Response>) {
	const res = await response;
	expect(res.status).toBe(200);
	return (await res.json()) as { allowed: boolean; generation: number; reason: string };
}
async function coordination(response: Promise<Response>) {
	const { headers } = await response;
	expect(headers.get('cache-control')).toBe('private, no-store');
	expect(headers.get('x-content-type-options')).toBe('nosniff');
	return result(response);
}
async function setup(job: string) {
	const f = await areaLandingFixture({ mock: true });
	try {
		await result(f.owner(job, 'worker'));
		for (const node of ['alpha', 'beta'] as const)
			await result(f.push(node, node, { title: 'MOCK ' + node, status: 'open' }));
		return f;
	} catch (error) {
		await f.stop();
		throw error;
	}
}
test('MOCK repository cannot be enabled in production', async () => {
	vi.stubEnv('NODE_ENV', 'production');
	try {
		await expect(areaLandingFixture({ mock: true })).rejects.toThrow(/MOCK requires Vitest/);
	} finally {
		vi.unstubAllEnvs();
	}
});
test('MOCK signed claims bind peer and attempt, normalize paths and release only owned paths', async () => {
	const f = await setup('claims');
	const claim = (peer: Peer, areas: string[], extra = {}) =>
		coordination(
			f.send(peer, '/sync/area-claim', { id: peer, repo, token: 'manual:fixture', areas, ...extra })
		);
	try {
		const first = await claim('alpha', ['Src/Café']);
		expect(first).toMatchObject({ allowed: true, recorded: true });
		expect(first).not.toHaveProperty('fields');
		expect(await claim('alpha', ['Src/Café'])).toEqual(first);
		await f.restart();
		expect(await claim('beta', ['src/cafe\u0301/lib'])).toMatchObject({
			allowed: false,
			holders: ['alpha']
		});
		expect(await claim('beta', ['src/cafeteria'])).toMatchObject({ allowed: true, recorded: true });
		const release = { id: 'alpha', mode: 'release' };
		expect((await claim('beta', ['Src/Café'], release)).allowed).toBe(false);
		expect((await claim('alpha', ['Src/Café'], { ...release, attempt: 2 })).allowed).toBe(false);
		expect((await claim('beta', ['.'])).allowed).toBe(false);
		expect((await claim('alpha', ['Src/Café'], release)).allowed).toBe(true);
		expect((await claim('beta', ['.'])).allowed).toBe(true);
		await result(f.push('beta', 'beta', { status: 'done' }));
		expect((await claim('alpha', ['.'])).allowed).toBe(true);
	} finally {
		await f.stop();
	}
});

function landing(f: Fixture, node: Peer, pr: number) {
	const ticket = '00000000-0000-4000-8000-00000000000' + pr;
	const checked = f.git.check(node);
	const request = (action: string, extra = {}, peer = node) =>
		coordination(f.send(peer, '/sync/landing', { id: node, pr, repo, ticket, action, ...extra }));
	return {
		request,
		checked,
		ticket,
		node,
		authorize: () => request('authorize', { base: checked.base, head: checked.head })
	};
}
test('MOCK two signed writers pin one checked Git candidate across restart and reject stale checks', async () => {
	const f = await setup('landing');
	try {
		const writers = [landing(f, 'alpha', 1), landing(f, 'beta', 2)];
		for (const w of writers)
			expect((await w.request('record-receipt', w.checked)).allowed).toBe(true);
		const waits = await Promise.all(writers.map((w) => w.request('wait')));
		expect(waits.filter((w) => w.allowed)).toHaveLength(1);
		const [first, next] = waits[0].allowed ? writers : writers.reverse();
		const { base, head } = first.checked;
		expect((await first.request('authorize', { base: head, head })).allowed).toBe(false);
		expect((await first.request('authorize', { base, head: next.checked.head })).allowed).toBe(
			false
		);
		expect(
			(await Promise.all([first.authorize(), next.authorize()])).map((v) => v.allowed)
		).toEqual([true, false]);
		await f.restart();
		expect((await first.authorize()).allowed).toBe(false);
		expect(await first.request('inspect')).toMatchObject({
			pinned: { ticket: first.ticket, base, head }
		});
		expect((await first.request('release', {}, next.node)).allowed).toBe(false);
		expect((await next.request('wait')).allowed).toBe(false);
		expect((await first.request('release')).allowed).toBe(true);
		expect((await next.request('wait')).allowed).toBe(true);
		expect((await next.authorize()).allowed).toBe(false);
		expect((await next.request('record-receipt', next.checked)).allowed).toBe(false);
		expect((await next.authorize()).allowed).toBe(false);
		expect((await first.request('wait')).allowed).toBe(false);
		expect(f.git.read()).toBe(base);
		expect(f.git.remotes()).toBe('');
	} finally {
		await f.stop();
	}
});

test('MOCK stale attempts and peer stop operations cannot release a launch', async () => {
	const f = await setup('claims');
	const path = '/sync/area-claim';
	const data = { repo, id: 'alpha', token: 'manual:fixture', areas: ['test'], attempt: 2 };
	try {
		expect((await f.send('alpha', path, { ...data, areas: ['test/../lib'] })).status).toBe(400);
		expect((await result(f.send('alpha', path, data))).allowed).toBe(true);
		await result(f.push('beta', 'alpha', { area_release: data.token, area_attempt: 2 }));
		await result(f.push('alpha', 'alpha', { area_release: data.token, area_attempt: 1 }));
		const rival = () => result(f.send('beta', path, { ...data, id: 'beta' }));
		expect((await rival()).allowed).toBe(false);
		await result(f.push('alpha', 'alpha', { area_release: data.token, area_attempt: 2 }));
		expect((await rival()).allowed).toBe(true);
	} finally {
		await f.stop();
	}
});

test('MOCK expired waiters lose their tickets and only an exact receipt can authorize', async () => {
	const f = await setup('landing');
	try {
		const a = landing(f, 'alpha', 1);
		const b = landing(f, 'beta', 2);
		expect((await a.request('record-receipt', a.checked)).allowed).toBe(true);
		expect((await a.request('wait', {}, 'beta')).allowed).toBe(false);
		expect((await a.request('wait')).allowed).toBe(true);
		expect((await a.request('renew')).allowed).toBe(true);
		expect((await a.request('authorize', { ...a.checked, tree: b.checked.tree })).allowed).toBe(
			false
		);
		await f.worker().query("UPDATE landing_queue SET touched=0 WHERE phase='waiting'");
		expect((await a.request('renew')).allowed).toBe(false);
		expect((await b.request('wait')).allowed).toBe(true);
		expect((await b.authorize()).allowed).toBe(false);
		expect(
			(await b.request('lookup-receipt', { ...a.checked, head: b.checked.head })).allowed
		).toBe(false);
		expect((await b.request('lookup-receipt', a.checked)).allowed).toBe(true);
		expect((await b.authorize()).allowed).toBe(false);
	} finally {
		await f.stop();
	}
});

test('MOCK shared callers and revoked peers cannot coordinate', async () => {
	const f = await setup('claims');
	try {
		const data = { repo, id: 'alpha', token: 'manual:fixture', areas: ['test'] };
		const path = '/sync/area-claim';
		const spoof = { ...data, accountId: 'another-account' };
		expect((await f.send('alpha', path, spoof)).status).toBe(400);
		const shared = await f
			.worker()
			.send({ method: 'POST', node: 'shared', path, text: JSON.stringify(data) });
		expect([401, 403, 404]).toContain(shared.status);
		expect((await f.revoke('alpha')).status).toBe(200);
		expect((await f.send('alpha', path, data)).status).toBe(401);
		expect((await f.send('alpha', '/sync/landing', {})).status).toBe(401);
		expect((await result(f.send('beta', path, { ...data, id: 'beta' }))).allowed).toBe(true);
	} finally {
		await f.stop();
	}
});

test('MOCK Ember work needs a completed independent review for the checked head', async () => {
	const f = await setup('landing');
	const a = landing(f, 'alpha', 1);
	try {
		const run = { id: 'author', item_id: 'alpha', started_at: 1, model: 'muse-ember-1.1' };
		await result(f.send('alpha', '/sync/machine', { runs: [run] }));
		await a.request('record-receipt', a.checked);
		expect((await a.request('wait')).allowed).toBe(true);
		expect((await a.authorize()).allowed).toBe(false);
		const title = 'Sol review for ' + repo + '#1 at ';
		await result(f.push('beta', 'review', { title: title + a.checked.base, status: 'done' }));
		const review = {
			id: 'review-run',
			item_id: 'review',
			started_at: 2,
			model: 'gpt-6.2-sol',
			cli: 'codex',
			effort: 'medium',
			state: 'finished',
			outcome: 'done'
		};
		await result(f.send('beta', '/sync/machine', { runs: [review] }));
		expect((await a.authorize()).allowed).toBe(false);
		await result(
			f.push('beta', 'review', {
				title: 'Sol review for fixture…',
				'note+': 'Original title: ' + title + a.checked.head + '\n\nMOCK'
			})
		);
		const next = { ...review, id: 'newer', started_at: 3 };
		await result(
			f.send('beta', '/sync/machine', { runs: [{ ...next, state: 'running' }, review] })
		);
		expect((await a.authorize()).allowed).toBe(false);
		await result(f.send('beta', '/sync/machine', { runs: [next] }));
		expect((await a.authorize()).allowed).toBe(true);
	} finally {
		await f.stop();
	}
});
