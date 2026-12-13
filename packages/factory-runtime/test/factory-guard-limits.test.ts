import { expect, it } from 'vitest';
import { permissionFixture, sms } from './support/factory-line/permissionFixture';

it('admits only three simultaneous texts across two runners and resets at the UTC day', async () => {
	const f = permissionFixture();
	const runners = [f.runner(), f.runner()];
	const results = await Promise.all(
		Array.from({ length: 10 }, (_, i) => runners[i % 2].start({ runId: String(i) }).result)
	);
	expect(results.filter((r) => r.status === 'passed')).toHaveLength(3);
	expect(f.calls).toHaveLength(3);
	expect(f.audit).toHaveLength(10);
	expect(f.audit.filter((a) => a.reason === 'day limit exceeded')).toHaveLength(7);
	await f.clock.advance(86_400_000);
	expect((await runners[0].start({ runId: 'tomorrow' }).result).status).toBe('passed');
});

it('checks run and hour limits together and never charges a refusal', async () => {
	const f = permissionFixture();
	f.spec.permissions[0].limits = { maxPerRun: 1, maxPerHour: 2 };
	const run = (runId: string) => f.runner().start({ runId }).result;
	expect((await run('a')).status).toBe('passed');
	expect((await run('a')).error).toMatch(/run limit/);
	expect((await run('b')).status).toBe('passed');
	expect((await run('c')).error).toMatch(/hour limit/);
	await f.clock.advance(3_600_000);
	expect((await run('c')).status).toBe('passed');
	expect((await run('d')).error).toMatch(/day limit/);
	expect(f.calls).toHaveLength(3);
});

it('refuses a write under either read-only restriction but allows a host-declared read', async () => {
	const f = permissionFixture();
	f.grants.put({ ...f.grant, limits: { readOnly: true } });
	expect((await f.runner().start({ runId: 'grant' }).result).error).toMatch(/read-only/);
	f.grants.put(f.grant);
	f.spec.permissions[0].limits.readOnly = true;
	expect((await f.runner().start({ runId: 'design' }).result).error).toMatch(/read-only/);
	f.adapter.readOnly = true;
	expect((await f.runner().start({ runId: 'read' }).result).status).toBe('passed');
	expect(f.calls).toHaveLength(1);
});

it.each(['design', 'grant'])(
	'checks the tighter %s spend cap atomically at the exact decimal boundary',
	async (owner) => {
		const f = permissionFixture();
		f.spec.permissions[0].limits = { maxSpendUsd: owner === 'design' ? 0.3 : 1 };
		f.grants.put({ ...f.grant, limits: { maxSpendUsd: owner === 'grant' ? 0.3 : 1 } });
		await Promise.all(['a', 'b', 'c', 'd'].map((runId) => f.runner().start({ runId }).result));
		expect(f.calls).toHaveLength(3);
		expect(f.audit.filter((a) => a.reason === 'spend limit exceeded')).toHaveLength(1);
	}
);

it('binds price to the host and refuses spend before executing a forged cheaper request', async () => {
	const f = permissionFixture();
	f.grants.put({ ...f.grant, limits: { maxSpendUsd: 0.09 } });
	const forged = { ...sms, costUsd: 0, readOnly: true, environment: 'mock' };
	const result = await f
		.runner(async ({ actions }) => {
			await actions.request(forged);
		})
		.start({ runId: 'forged' }).result;
	expect(result.error).toMatch(/spend/);
	expect(f.calls).toHaveLength(0);
	expect(f.audit).toMatchObject([{ result: 'refused', costUsd: 0.1, mock: false }]);
});

it('reserves the factory budget before concurrent requests and includes guarded cost in receipts', async () => {
	const f = permissionFixture();
	f.spec.budget.maxRunUsd = 0.15;
	const result = await f
		.runner(async ({ actions }) => {
			await Promise.allSettled([actions.request(sms), actions.request(sms)]);
		})
		.start({ runId: 'race' }).result;
	expect(f.calls).toHaveLength(1);
	expect(f.audit.find((a) => a.result === 'refused')?.reason).toMatch(/budget/);
	expect(result.spentUsd).toBe(0.1);
	expect(result.receipts[0].costUsd).toBe(0.1);
});

it.each([-1, NaN, Infinity])('fails closed on invalid adapter cost %s', async (costUsd) => {
	const f = permissionFixture();
	f.adapter.costUsd = costUsd;
	const result = await f.runner().start({ runId: 'invalid' }).result;
	expect(result.error).toMatch(/invalid action cost/);
	expect(f.calls).toHaveLength(0);
	expect(f.audit).toMatchObject([{ result: 'refused' }]);
});

it('refuses undeclared scopes even with matching app consent and an adapter', async () => {
	const f = permissionFixture();
	f.spec.permissions[0].scope = 'personal';
	expect((await f.runner().start({ runId: 'scope' }).result).error).toMatch(/scope/);
	expect(f.audit).toMatchObject([{ result: 'refused', reason: 'scope not declared' }]);
	expect(f.calls).toHaveLength(0);
});

it('does not increase the design allowance for a second recipient in the same scope', async () => {
	const f = permissionFixture();
	f.spec.permissions[0].limits = { maxPerDay: 1 };
	const other = { ...sms, target: 'second' };
	f.grants.put({ ...f.grant, ...other, id: 'other' });
	f.permissions.adapters = [f.adapter, { ...f.adapter, ...other }];
	await f.runner().start({ runId: 'first' }).result;
	const result = await f
		.runner(async ({ actions }) => {
			await actions.request(other);
		})
		.start({ runId: 'second' }).result;
	expect(result.error).toMatch(/day limit/);
	expect(f.calls).toHaveLength(1);
});

it('refuses an unrepresentable spend limit instead of treating it as unlimited', async () => {
	const f = permissionFixture();
	f.grants.put({ ...f.grant, limits: { maxSpendUsd: 0.0000001 } });
	expect((await f.runner().start({ runId: 'precision' }).result).error).toMatch(/spend/);
	expect(f.calls).toHaveLength(0);
});
