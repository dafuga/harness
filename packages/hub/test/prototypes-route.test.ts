import { expect, test, vi } from 'vitest';
import { HUB_API_FACTORY_BINDINGS } from '../src/lib/factories/hubApiFactoryDispatch';

import { PrototypesFactory } from '../src/lib/factories/PrototypesFactory';
import { commit, project, unit } from './support/projectionFixture';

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

test('App submits only to the selected part and does not retry an uncertain write', async () => {
	const scope = { projectId: project.id, branch: 'feat/a/b', commit, version: 'v001' };
	const send = vi
		.fn()
		.mockResolvedValueOnce(new Response())
		.mockRejectedValueOnce(Error('offline'));
	const app = new PrototypesFactory(send);
	await app.preview(unit.id, scope);
	expect(send.mock.calls[0][0]).toBe(
		'/api/prototypes/' + unit.id + '?' + new URLSearchParams(scope)
	);
	const change = {
		...scope,
		action: 'comment' as const,
		text: 'More room',
		requestId: crypto.randomUUID(),
		preview: 'a'.repeat(64)
	};
	await expect(app.submit(unit.id, change)).rejects.toThrow('offline');
	expect(send).toHaveBeenCalledTimes(2);
	expect(send.mock.calls[1]).toEqual([
		'/api/prototypes/' + unit.id,
		expect.objectContaining({
			method: 'POST',
			redirect: 'error',
			credentials: 'same-origin',
			body: expect.any(String)
		})
	]);
	expect(JSON.parse(send.mock.calls[1][1].body)).toEqual(change);
});
