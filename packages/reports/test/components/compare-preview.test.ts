import { afterEach, expect, test, vi } from 'vitest';
import {
	openReference,
	projectComparison,
	type Sources
} from '../../src/components/projects-sessions/hub-home/comparePreview';
const one = 'a'.repeat(64);
const two = one.slice(0, -1) + 'b';
const source: Sources = {
	ok: true,
	projectId: 'nudge',
	revision: 'current',
	buildsRevision: 'builds',
	comments: [],
	environments: [
		{ id: 'dev', version: 'v2', health: 'healthy', live: true },
		{ id: 'test', version: 'v1', health: 'healthy', live: true }
	],
	builds: [{ version: 'v1', commit: 'abc', note: '', builtAt: 'now', openable: true }],
	prototypeVersions: [one, two].map((revision, index) => ({
		planId: 'nudge',
		planTitle: 'Nudge',
		version: revision.slice(0, 8),
		revision,
		latest: index === 0
	}))
};
afterEach(() => vi.unstubAllGlobals());
test('historical selection retains all 64 characters even with identical version prefixes', async () => {
	const result = projectComparison(source, `p:nudge:${one}`, null, { sync: true, page: 'home' });
	expect(result.left.key).toBe(`p:nudge:${two}`);
	expect(result.right.key).toBe(`p:nudge:${one}`);
	expect(result.sameVersion).toBe(false);
	expect(result.leftPageIndex).toBe(0);
	const request = vi.fn(async () => new Response('', { status: 404 }));
	vi.stubGlobal('fetch', request);
	await expect(openReference(source, result.left.key)).rejects.toThrow();
	expect(request).toHaveBeenCalledWith(
		'/api/prototypes/imports?project=nudge&revision=' + two,
		expect.anything()
	);
});
test('selects the other running version for an app and keeps the current side fixed', () => {
	const view = projectComparison(source, 'e:dev', null, { sync: true, page: 'Tasks' });
	expect(view.left.key).toBe('e:test');
	expect(view.right.key).toBe('e:dev');
	expect(projectComparison(source, 'e:dev', 'b:v1', { sync: false, page: 'Tasks' }).left.kind).toBe(
		'build'
	);
});
test('rejects a stale build intent even when its version label matches', async () => {
	const intent = {
		action: 'open',
		method: 'POST',
		endpoint: '/open',
		projectId: 'nudge',
		version: 'v1',
		commit: 'different',
		address: 'https://preview.example.test',
		expectedRevision: 'builds',
		currentRevision: 'builds',
		idempotencyKey: 'one',
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		executedProductionAction: false
	};
	vi.stubGlobal('fetch', async () => Response.json({ intent }));
	await expect(openReference(source, 'b:v1')).rejects.toThrow('Build changed');
	intent.commit = 'abc';
	await expect(openReference(source, 'b:v1')).resolves.toMatchObject({
		environment: { id: 'b:v1', version: 'v1', address: intent.address }
	});
});
test('never fetches an unlisted revision or a build marked unavailable', async () => {
	const request = vi.fn();
	vi.stubGlobal('fetch', request);
	await expect(openReference(source, 'p:nudge:missing')).rejects.toThrow();
	await expect(
		openReference({ ...source, builds: [{ ...source.builds[0]!, openable: false }] }, 'b:v1')
	).rejects.toThrow();
	expect(request).not.toHaveBeenCalled();
});
