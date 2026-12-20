import { expect, test } from 'vitest';
import { makeFixture, NOW } from './models-server-factory.fixture';

test('published exhaustion and local exhaustion both exclude fallback candidates', async () => {
	const { factory, call } = makeFixture();
	const payload = {
		table: { defaultEmber: true, coordinator: 'opus:high', mapEmberEscapes: ['auth'] },
		routing: {
			taskRoutes: { default: ['ember:medium'] },
			ladder: [{ id: 'haiku', model: 'haiku', effort: 'low' }],
			exhaustedModels: ['ember']
		},
		set_at: NOW,
		operation: 'op-route-skip'
	};
	expect((await call('POST', '/sync/model-status', 'dcnuc3', { payload })).status).toBe(200);
	expect(factory.route({ task_type: 'default' })).toMatchObject({
		ok: true,
		decision: { model: 'haiku' },
		fallback: true
	});
	expect(factory.route({ task_type: 'default' }, ['haiku'])).toMatchObject({
		ok: false,
		status: 503
	});
});
