import { expect, it } from 'vitest';
import { FactoryLineRunner } from '../src/index';
import type { FactoryActions } from '../src/index';
import { aiStep, deferred, flush } from './support/factory-line/lineSpec';
import { permissionFixture, sms } from './support/factory-line/permissionFixture';

it('refuses an ungranted target before dispatch, once even with retries, with a complete audit', async () => {
	const f = permissionFixture();
	f.adapter.target = 'someone else';
	const handle = f
		.runner(async ({ actions }) => {
			await actions.request({ ...sms, target: 'someone else' });
		})
		.start({ runId: 'refusal' });
	expect(await handle.result).toMatchObject({ status: 'failed', error: 'no matching grant' });
	expect(f.calls).toEqual([]);
	expect(f.audit).toEqual([
		{
			time: 0,
			factory: 'TestLine',
			step: 'send',
			action: 'text',
			target: 'someone else',
			runId: 'refusal',
			environment: 'test',
			grant: null,
			result: 'refused',
			reason: 'no matching grant',
			costUsd: 0.1,
			mock: false
		}
	]);
	expect(handle.actionAudit).toEqual(f.audit);
});

it.each(['app', 'actsFor', 'factory', 'environment', 'action', 'scope', 'target'] as const)(
	'refuses a stale or mis-scoped grant returned by the host for %s',
	async (field) => {
		const f = permissionFixture();
		f.permissions.grants = { read: async () => ({ ...f.grant, [field]: 'live' }) };
		expect((await f.runner().start({ runId: field }).result).error).toMatch(/grant/);
		expect(f.calls).toHaveLength(0);
		expect(f.audit).toHaveLength(1);
	}
);

it('reads consent again within one attempt and audits before each dispatch', async () => {
	const f = permissionFixture();
	const runner = f.runner(async ({ actions }) => {
		expect(await actions.request({ ...sms, input: 'first' })).toBe('sent');
		f.grants.revoke(f.grant);
		await actions.request(sms);
	});
	const result = await runner.start({ runId: 'revoke' }).result;
	expect(result.status).toBe('failed');
	expect(f.calls).toEqual(['first']);
	expect(result.spentUsd).toBe(0.1);
	expect(result.receipts[0].costUsd).toBe(0.1);
	expect(f.audit).toMatchObject([
		{ result: 'allowed', grant: 'consent', reason: 'granted', costUsd: 0.1 },
		{ result: 'refused', grant: null, reason: 'no matching grant' }
	]);
});

it('limits AI tools to declared code actions and rechecks the same grant on every call', async () => {
	const f = permissionFixture();
	const model = aiStep('send', 1000);
	if (model.kind !== 'ai' || !model.ai) throw new Error('expected AI fixture');
	model.ai.tools = ['tool'];
	f.spec.steps = [
		{ ...f.spec.steps[0], ...model, outsideActions: [] } as (typeof f.spec.steps)[number],
		{ ...f.spec.steps[0], id: 'tool', after: ['send'] }
	];
	const runner = f.runner(async ({ actions, step }) => {
		expect(Object.keys(actions)).toEqual(['request']);
		step.outsideActions?.push('text');
		if (step.kind === 'ai') step.ai.tools.push('other');
		await expect(actions.request(sms)).rejects.toThrow('not declared');
		await expect(actions.request({ ...sms, tool: 'other' })).rejects.toThrow('tool');
		await expect(actions.request({ ...sms, tool: 'tool', action: 'email' })).rejects.toThrow(
			'action'
		);
		const request = { ...sms, tool: 'tool' };
		await actions.request(request);
		f.grants.revoke(f.grant);
		await actions.request(request);
	});
	expect((await runner.start({ runId: 'ai' }).result).status).toBe('failed');
	expect(f.calls).toHaveLength(1);
	expect(f.audit.map((a) => a.result)).toEqual([
		'refused',
		'refused',
		'refused',
		'allowed',
		'refused'
	]);
	expect(f.audit.at(-1)).toMatchObject({ step: 'send', tool: 'tool', reason: 'no matching grant' });
});

it('marks mock verdicts with no grant, counter, provider or spend', async () => {
	const f = permissionFixture();
	f.spec.context.environment = 'mock';
	f.permissions.grants = {
		read: async () => {
			throw new Error('unexpected grant read');
		}
	};
	f.permissions.counter = {
		consume: async () => {
			throw new Error('unexpected charge');
		}
	};
	const result = await f
		.runner(async ({ actions }) => {
			await actions.request(sms);
			await expect(actions.request({ ...sms, action: 'email' })).rejects.toThrow('MOCK');
		})
		.start({ runId: 'mock' }).result;
	expect(result).toMatchObject({ status: 'passed', spentUsd: 0 });
	expect(f.calls).toHaveLength(0);
	expect(f.audit).toMatchObject([
		{ mock: true, reason: 'MOCK', result: 'allowed', grant: null, costUsd: 0 },
		{ mock: true, result: 'refused', costUsd: 0 }
	]);
});

it('defaults to no provider access and exposes the refusal on the run handle', async () => {
	const { spec } = permissionFixture();
	const handle = new FactoryLineRunner({
		spec,
		steps: {
			send: async ({ actions }) => {
				await actions.request(sms);
			}
		}
	}).start({ runId: 'unconfigured' });
	expect((await handle.result).status).toBe('failed');
	expect(handle.actionAudit).toMatchObject([
		{ result: 'refused', reason: expect.stringMatching(/adapter/) }
	]);
});

it('refuses escaped capabilities after a step returns', async () => {
	const f = permissionFixture();
	let escaped!: FactoryActions;
	await f.runner(({ actions }) => void (escaped = actions)).start({ runId: 'stale' }).result;
	await expect(escaped.request(sms)).rejects.toThrow('inactive');
	expect(f.calls).toHaveLength(0);
	expect(f.audit).toMatchObject([{ result: 'refused' }]);
});

it('does not dispatch when cancellation races a pending consent lookup', async () => {
	const f = permissionFixture();
	const pending = deferred<typeof f.grant>();
	f.permissions.grants = { read: () => pending.promise };
	const handle = f.runner().start({ runId: 'cancel' });
	await flush();
	handle.cancel();
	pending.resolve(f.grant);
	await handle.result;
	await flush();
	expect(f.calls).toHaveLength(0);
	expect(f.audit).toMatchObject([{ result: 'refused', reason: 'step inactive' }]);
});

it.each(['grants', 'counter', 'audit'])(
	'fails closed on %s outage with no dispatch or retries',
	async (port) => {
		const f = permissionFixture();
		const fail = async (): Promise<never> => {
			throw new Error('private storage detail');
		};
		if (port === 'grants') f.permissions.grants = { read: fail };
		if (port === 'counter') f.permissions.counter = { consume: fail };
		if (port === 'audit') f.permissions.audit = fail;
		const handle = f.runner().start({ runId: 'unavailable' });
		const result = await handle.result;
		expect(result.status).toBe('failed');
		expect(result.error).not.toContain('private storage detail');
		expect(handle.actionAudit).toHaveLength(1);
		expect(f.calls).toHaveLength(0);
		expect(result.spentUsd).toBe(0);
	}
);

it('waits for the durable permission record before calling an outside adapter', async () => {
	const f = permissionFixture();
	const stored = deferred();
	f.permissions.audit = (entry) => {
		f.audit.push(entry);
		return stored.promise;
	};
	const handle = f.runner().start({ runId: 'audit' });
	await flush();
	expect(f.audit).toMatchObject([{ result: 'allowed' }]);
	expect(f.calls).toHaveLength(0);
	stored.resolve();
	expect((await handle.result).status).toBe('passed');
	expect(f.calls).toHaveLength(1);
});
