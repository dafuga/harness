import { expect, test } from 'vitest';
import { servePrototypeImports } from '../../src/lib/factories/PrototypesServerFactory.imports';
import type { PrototypeImportsDeps } from '../../src/repositories/projects-sessions/PrototypeBundleRepository.types';

const OWNER = 'synthetic-owner';
const URL_IMPORTS = 'https://hub.example/api/prototypes/imports';

async function call(
	found: { id?: string; kind?: string; resource?: string } | null,
	options: { ownerId?: string; method?: string; fails?: boolean } = {}
) {
	const calls: string[] = [];
	const { id = OWNER, kind = 'browser', resource = 'projects' } = found ?? {};
	const deps = {
		ownerId: 'ownerId' in options ? options.ownerId : OWNER,
		sessions: {
			resolve: async () => {
				calls.push('session');
				return found && { actor: { id }, kind, resource };
			}
		},
		bucket: {
			get: async () => {
				calls.push('bucket');
				if (options.fails) throw new Error('store');
				return null;
			}
		},
		now: () => 0
	} as unknown as PrototypeImportsDeps;
	const request = new Request(URL_IMPORTS, { method: options.method ?? 'GET' });
	const response = await servePrototypeImports(request, deps);
	return { reply: [response.status, await response.json()], calls, headers: response.headers };
}

test('imports refuse a missing owner before any session lookup', async () => {
	for (const ownerId of [undefined, '', '   ']) {
		const { reply, calls } = await call({}, { ownerId });
		expect(reply).toEqual([404, { error: 'not-found' }]);
		expect(calls).toEqual([]);
	}
});

test('only the owner in a browser or a projects app session reaches the store', async () => {
	expect((await call(null)).reply).toEqual([401, { error: 'session-required' }]);
	for (const found of [
		{ id: 'synthetic-other' },
		{ id: '   ' },
		{ id: '' },
		{ id: ` ${OWNER} ` },
		{ kind: 'native', resource: 'reviews' },
		{ kind: 'device' }
	]) {
		const { reply, calls } = await call(found, { method: 'PUT' });
		expect(reply).toEqual([403, { error: 'forbidden' }]);
		expect(calls).toEqual(['session']);
	}
	for (const found of [{}, { resource: 'reviews' }, { kind: 'native' }])
		expect((await call(found, { ownerId: ` ${OWNER} ` })).reply).toEqual([200, { projects: [] }]);
});

test('whole line: method refused after access, and a failed store is private', async () => {
	expect((await call({}, { method: 'PUT' })).reply).toEqual([405, { error: 'method-denied' }]);
	const failed = await call({}, { fails: true });
	expect(failed.reply).toEqual([503, { error: 'unavailable' }]);
	expect(failed.calls).toEqual(['session', 'bucket']);
	expect(failed.headers.get('Cache-Control')).toBe('private, no-store');
	expect(failed.headers.get('Referrer-Policy')).toBe('no-referrer');
});
