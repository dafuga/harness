import { expect, test } from 'vitest';
import { HUB_API_FACTORY_BINDINGS } from '../src/lib/factories/hubApiFactoryDispatch';

test('registers one prototype route for scoped reads and writes', () => {
	expect(
		HUB_API_FACTORY_BINDINGS.filter((b) => b.routes.includes('/api/prototypes/[plan]'))
	).toEqual([
		{
			factory: 'PrototypesServerFactory',
			routes: ['/api/prototypes/[plan]'],
			methods: ['GET', 'POST']
		}
	]);
});

test.each(['GET', 'POST'] as const)('prototype %s requires a session', async (method) => {
	const handlers = await import('../src/routes/api/prototypes/[plan]/+server');
	const request = new Request('https://hub.example/api/prototypes/page.tasks', { method });
	const response = await handlers[method]({ request, params: { plan: 'page.tasks' } });
	expect(response.status).toBe(401);
	expect(await response.json()).toEqual({ error: 'session-required' });
});
