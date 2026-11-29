import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TrackerProviderPreferenceAdapter } from '../../../src/adapters/agents-providers/TrackerProviderPreferenceAdapter';
import { trackerWorkerClient } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerWorkerClient';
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
const codexOnly = { provider: 'codex', until: null };
const quota = () => Object.assign(new Error('quota'), { quotaRejected: true });

/** One queued task, and a worker whose Tracker gives `answers` in turn, then the last one again. */
async function dispatch(
	answers: Array<string | typeof codexOnly | undefined>,
	{ input = {}, rejections = 0 }: { input?: Record<string, unknown>; rejections?: number } = {}
) {
	const f = await moduleTaskFixture();
	const service = new ModuleTaskService(f.root);
	await service.feature({ id: 'checkout', goal: 'Reliable checkout', tldr: 'Orders.' });
	await service.add(JSON.parse(await readFile(await f.input(input), 'utf8')));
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
			preference: new TrackerProviderPreferenceAdapter({
				path: trackerWorkerClient(join(f.root, '.git'), {
					node: 'fixture',
					role: 'hub',
					apiPort: 4567,
					syncPort: 4568
				}),
				fetch: async () => {
					const answer = answers[Math.min(reads++, answers.length - 1)];
					const active =
						typeof answer === 'string' ? { provider: 'claude', until: answer } : answer;
					return Response.json({ provider_preference: active ?? null });
				}
			})
		}
	);
	const result = async () => (await service.show('orders-validation')).task.result;
	return { f, worker, calls, result };
}

test('Claude only runs a headless auto task on Haiku medium, then the usual model returns', async () => {
	for (const [answer, expected] of [
		[later(), 'claude-haiku-5-5/medium'],
		[undefined, 'gpt-6-luna/medium']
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

test.each([
	['browser work with Codex-only set', [codexOnly], ['tests/e2e/orders.spec.ts']],
	['headless work where Tracker becomes unreadable', [codexOnly, undefined], []],
	['headless work where Codex-only begins during the run', [undefined, codexOnly], []]
] as const)(
	'keeps module jobs on Luna without a Claude quota fallback: %s',
	async (_row, answers, files) => {
		const { f, worker, calls, result } = await dispatch([...answers], {
			input: { verificationFiles: [...files] },
			rejections: 1
		});
		try {
			expect((await worker.once('owner')).status).toBe('failed');
			expect(calls).toEqual(['gpt-6-luna/medium']);
			expect(await result()).toMatchObject({ provider: 'codex', fallback: false });
		} finally {
			await f.dispose();
		}
	}
);

test('after the preference ends a Claude quota rejection falls back to Codex again', async () => {
	const ended = new Date(Date.now() - 1000).toISOString();
	const { f, worker, calls } = await dispatch([ended, undefined], {
		input: { verificationFiles: ['tests/e2e/orders.spec.ts'] },
		rejections: 1
	});
	try {
		await worker.once('owner');
		expect(calls).toEqual(['claude-haiku-5-5/medium', 'gpt-6-luna/max']);
	} finally {
		await f.dispose();
	}
});

test('an exact model still wins while Claude is preferred', async () => {
	const { f, worker, calls } = await dispatch([later()], {
		input: { model: 'gpt-6-luna', intelligence: 'max' }
	});
	try {
		await worker.once('owner');
		expect(calls).toEqual(['gpt-6-luna/max']);
	} finally {
		await f.dispose();
	}
});

test.each([
	['codex', 'on', 'review'],
	['claude', 'on', 'blocked'],
	['codex', 'off', 'blocked']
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
