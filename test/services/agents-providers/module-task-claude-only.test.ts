import { readFile } from 'node:fs/promises';
import { test } from 'vitest';
import { ModuleTaskService } from '../../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import {
	readCooldowns,
	recordCooldown
} from '../../../src/services/agents-providers/module-task-worker-service/providerCooldown';
import { expect } from '../../verificationExpect';
import { moduleTaskFixture } from '../../support/moduleTaskFixture';

const quota = () => Object.assign(new Error('quota'), { quotaRejected: true });

/** One queued task with a fake provider. */
async function dispatch({
	input = {},
	rejections = 0
}: { input?: Record<string, unknown>; rejections?: number } = {}) {
	const f = await moduleTaskFixture();
	const service = new ModuleTaskService(f.root);
	await service.feature({ id: 'checkout', goal: 'Reliable checkout', tldr: 'Orders.' });
	try {
		await service.add(JSON.parse(await readFile(await f.input(input), 'utf8')));
	} catch (error) {
		await f.dispose();
		throw error;
	}
	const calls: string[] = [];
	const worker = new ModuleTaskWorkerService(f.root, {
		run: async ({ provider, model, intelligence }) => {
			calls.push(`${model}/${intelligence}`);
			if (calls.length <= rejections) throw quota();
			return { provider, model, intelligence, text: 'Done', reportedModel: model };
		}
	});
	const result = async () => (await service.show('orders-validation')).task.result;
	return { f, worker, calls, result };
}

test('auto module jobs use Haiku regardless of Tracker preference', async () => {
	const { f, worker, calls } = await dispatch();
	try {
		await worker.once('owner');
		expect(calls).toEqual(['claude-haiku-5-5/medium']);
	} finally {
		await f.dispose();
	}
});

test.each([
	['headless', []],
	['browser', ['tests/e2e/orders.spec.ts']]
] as const)('a Haiku quota rejection stops the %s module attempt', async (_name, browser) => {
	const { f, worker, calls, result } = await dispatch({
		input: { verificationFiles: browser },
		rejections: 1
	});
	try {
		expect((await worker.once('owner')).status).toBe('failed');
		expect(calls).toEqual(['claude-haiku-5-5/medium']);
		expect(await result()).toMatchObject({ provider: 'claude', fallback: false });
		expect(await readCooldowns(f.root)).toHaveProperty('claude');
	} finally {
		await f.dispose();
	}
});

test('an explicit non-Haiku module model is refused', async () => {
	const accepted = await dispatch({
		input: { model: 'gpt-6-luna', intelligence: 'max' }
	}).then(
		async ({ f }) => {
			await f.dispose();
			return true;
		},
		(error: Error) => error.message
	);
	expect(accepted).toContain('claude-haiku-5-5');
});

test.each([
	['codex', 'review'],
	['claude', 'blocked']
] as const)('preflight checks the chosen provider when %s is cooling', async (provider, status) => {
	const { f, worker } = await dispatch();
	try {
		await recordCooldown(f.root, provider);
		expect((await worker.once('owner')).status).toBe(status);
	} finally {
		await f.dispose();
	}
});
