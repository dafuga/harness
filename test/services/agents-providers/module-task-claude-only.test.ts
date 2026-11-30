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

const later = () => new Date(Date.now() + 3_600_000).toISOString();
const quota = () => Object.assign(new Error('quota'), { quotaRejected: true });

/** One queued task, and a worker whose Tracker gives `answers` in turn, then the last one again. */
async function dispatch(
	answers: Array<string | undefined>,
	{ input = {}, rejections = 0 }: { input?: Record<string, unknown>; rejections?: number } = {}
) {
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
	let reads = 0;
	const worker = new ModuleTaskWorkerService(
		f.root,
		{
			run: async ({ provider, model, intelligence }) => {
				calls.push(`${model}/${intelligence}`);
				if (calls.length <= rejections) throw quota();
				return { provider, model, intelligence, text: 'Done', reportedModel: model };
			}
		},
		undefined,
		{
			preference: {
				claudeOnlyUntil: async () => answers[Math.min(reads++, answers.length - 1)]
			}
		}
	);
	const result = async () => (await service.show('orders-validation')).task.result;
	return { f, worker, calls, result };
}

test('auto module jobs use Haiku regardless of Tracker preference', async () => {
	for (const [answer, expected] of [
		[later(), 'claude-haiku-5-5/medium'],
		[undefined, 'claude-haiku-5-5/medium']
	]) {
		const { f, worker, calls } = await dispatch([answer]);
		try {
			await worker.once('owner');
			expect(calls).toEqual([expected]);
		} finally {
			await f.dispose();
		}
	}
});

test.each([
	['preference stays on', [later(), later()]],
	['Tracker goes quiet before the preference ends', [later(), undefined]],
	['preference begins during a Haiku run', [undefined, later()]]
])('a Claude quota rejection never reaches Codex when the %s', async (name, answers) => {
	const browser = name.endsWith('Haiku run') ? ['tests/e2e/orders.spec.ts'] : [];
	const { f, worker, calls, result } = await dispatch(answers, {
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

test('Haiku quota exhaustion does not start another provider after the preference ends', async () => {
	const ended = new Date(Date.now() - 1000).toISOString();
	const { f, worker, calls } = await dispatch([ended, undefined], {
		input: { verificationFiles: ['tests/e2e/orders.spec.ts'] },
		rejections: 1
	});
	try {
		expect((await worker.once('owner')).status).toBe('failed');
		expect(calls).toEqual(['claude-haiku-5-5/medium']);
	} finally {
		await f.dispose();
	}
});

test('an explicit non-Haiku module model is refused', async () => {
	const accepted = await dispatch([later()], {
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
	['codex', 'on', 'review'],
	['claude', 'on', 'blocked'],
	['codex', 'off', 'review']
] as const)(
	'preflight checks the chosen provider: %s cooling with the preference %s',
	async (provider, preference, status) => {
		const { f, worker } = await dispatch([preference === 'on' ? later() : undefined]);
		try {
			await recordCooldown(f.root, provider);
			expect((await worker.once('owner')).status).toBe(status);
		} finally {
			await f.dispose();
		}
	}
);
