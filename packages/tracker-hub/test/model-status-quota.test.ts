import { expect, test } from 'vitest';
import { fixture, noon } from './support/jobWorker';

const path = '/sync/model-status';

function snapshot(exhaustedModels: unknown, version: number) {
	return {
		table: { defaultAstra: true, design: 'haiku:high' },
		operation: 'quota-' + version,
		expected_version: version - 1,
		set_at: noon + version,
		routing: {
			taskRoutes: {
				simple: ['haiku:low', 'haiku:high', 'sonnet:medium', 'opus:high'],
				hard: ['haiku']
			},
			exhaustedModels
		}
	};
}

test('MOCK signed Worker routing skips exhausted models only within the published task policy', async () => {
	const { mf, call, enable } = await fixture('test');
	const route = (task_type: string) => call(path + '/route', { task_type, exhaustedModels: [] });
	try {
		await enable('model-status');
		expect((await route('simple')).status).toBe(404);
		expect((await call(path, snapshot([1], 1))).status).toBe(400);
		expect((await call(path, snapshot(['haiku'], 1))).status).toBe(200);
		const { record } = (await (await call(path)).json()) as { record: { hash: string } };
		expect(record).toMatchObject({ version: 1, routing: { exhaustedModels: ['haiku'] } });
		expect(await (await route('simple')).json()).toMatchObject({
			decision: {
				model: 'sonnet',
				effort: 'medium',
				version: 1,
				hash: record.hash,
				reason: expect.stringContaining('quota')
			}
		});
		for (const task of ['hard', 'design']) expect((await route(task)).status).toBe(429);
		expect(await (await route('default')).json()).toMatchObject({
			decision: { model: 'gpt-6.3-astra' }
		});
		expect((await call(path, snapshot([], 2))).status).toBe(200);
		expect(await (await route('simple')).json()).toMatchObject({
			decision: {
				version: 2,
				model: 'haiku',
				effort: 'low',
				hash: expect.not.stringMatching(record.hash)
			}
		});
	} finally {
		await mf.dispose();
	}
});
