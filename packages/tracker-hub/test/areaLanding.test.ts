import { expect, test, vi } from 'vitest';
import { areaLandingFixture, repo, type Peer } from './support/areaLandingFixture';

type Fixture = Awaited<ReturnType<typeof areaLandingFixture>>;
async function result(response: Promise<Response>) {
	const res = await response;
	expect(res.status).toBe(200);
	return (await res.json()) as { allowed: boolean; generation: number; reason: string };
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
		result(
			f.send(peer, '/sync/area-claim', { id: peer, repo, token: 'manual:fixture', areas, ...extra })
		);
	try {
		expect(await claim('alpha', ['Src/Café'])).toMatchObject({ allowed: true, recorded: true });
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
		result(f.send(peer, '/sync/landing', { id: node, pr, repo, ticket, action, ...extra }));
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
		expect((await first.request('wait')).allowed).toBe(false);
		expect(f.git.read()).toBe(base);
		expect(f.git.remotes()).toBe('');
	} finally {
		await f.stop();
	}
});
