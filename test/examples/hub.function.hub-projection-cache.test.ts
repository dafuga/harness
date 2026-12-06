import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { hubProjectionCache } from '../../packages/hub/src/utils/development-tooling/hubProjectionCache';
import type { HubSourceContext } from '../../packages/hub/src/utils/development-tooling/hubSource';
import type { CacheEntry } from '../../packages/collaboration/src/models/planning-collaboration/Collaboration.types';

const repository = {
	id: 7,
	owner: 'example',
	name: 'project',
	private: false,
	installationId: 3
};
const source = {
	resolve: async () => ({ commit: 'commit', tree: 'tree' }),
	tree: async () => [],
	read: async () => new Uint8Array(),
	validateAnchor: async () => undefined,
	raw: async () => new Uint8Array(),
	branches: async () => [],
	commits: async () => [],
	changed: async () => [],
	optionalRef: async () => null
};
const identity = {
	principalId: 'principal',
	projectId: '00000000-0000-4000-8000-000000000007',
	repositoryId: repository.id,
	requestedRef: 'main',
	sourceCommit: 'a'.repeat(40),
	sourceTree: 'b'.repeat(40),
	notesRef: null,
	notesRevision: null,
	evidenceRef: null,
	evidenceRevision: null,
	historyIndexRevision: null,
	artifactHash: null,
	profile: null
};

function context() {
	const entries = new Map<string, CacheEntry>();
	const cache = {
		get: async (key: string) => entries.get(key) ?? null,
		put: async (key: string, entry: CacheEntry) => {
			entries.set(key, entry);
		},
		delete: async (key: string) => {
			entries.delete(key);
		}
	};
	return {
		context: {
			source,
			repository,
			commit: 'commit',
			entries: [],
			identity,
			cache
		} satisfies HubSourceContext,
		entries
	};
}

function named(value: unknown) {
	if (
		typeof value === 'object' &&
		value !== null &&
		'name' in value &&
		typeof value.name === 'string'
	)
		return { name: value.name };
	throw new Error('projection has no name');
}

const profile = { profile: 'summary-v1', accept: named };

test('Loads and accepts a projection when the cache is empty', async () => {
	const fixture = context();
	let loads = 0;
	const accepted: string[] = [];
	const actual = await hubProjectionCache(
		fixture.context,
		{
			profile: profile.profile,
			accept: (value) => {
				accepted.push('accepted');
				return named(value);
			}
		},
		async () => {
			loads += 1;
			return { name: 'fresh' };
		}
	);
	expect([actual, loads, accepted]).toEqual([{ name: 'fresh' }, 1, ['accepted']]);
	recordExampleCases(
		{
			unitId: 'hub.function.hub-projection-cache',
			symbol: 'hubProjectionCache',
			state: 'loads-and-accepts-a-projection-when-the-cache-is-empty',
			evidence: 'examples-cases',
			file: 'loads-and-accepts-a-projection-when-the-cache-is-empty.json'
		},
		[
			{
				name: 'empty cache loads then accepts fresh projection',
				input: { profile: profile.profile },
				output: actual
			}
		]
	);
});

test('Reuses a previously stored acceptable projection', async () => {
	const fixture = context();
	let loads = 0;
	const projection = { profile: profile.profile, accept: profile.accept };
	const first = await hubProjectionCache(fixture.context, projection, async () => {
		loads += 1;
		return { name: 'stored' };
	});
	const second = await hubProjectionCache(fixture.context, projection, async () => {
		loads += 1;
		return { name: 'unexpected' };
	});
	expect([first, second, loads]).toEqual([{ name: 'stored' }, { name: 'stored' }, 1]);
	recordExampleCases(
		{
			unitId: 'hub.function.hub-projection-cache',
			symbol: 'hubProjectionCache',
			state: 'reuses-a-previously-stored-acceptable-projection',
			evidence: 'examples-cases',
			file: 'reuses-a-previously-stored-acceptable-projection.json'
		},
		[
			{
				name: 'second call uses cached JSON',
				input: { profile: profile.profile, calls: 2 },
				output: { first, second, loads }
			}
		]
	);
});

test('Recovers when the cached projection no longer validates', async () => {
	const fixture = context();
	let loads = 0;
	await hubProjectionCache(fixture.context, profile, async () => ({ name: 'stale' }));
	const projection = {
		profile: profile.profile,
		accept: (value: unknown) => {
			const result = named(value);
			if (result.name === 'stale') throw new Error('stale projection');
			return result;
		}
	};
	const actual = await hubProjectionCache(fixture.context, projection, async () => {
		loads += 1;
		return { name: 'recovered' };
	});
	expect([actual, loads, fixture.entries.size]).toEqual([{ name: 'recovered' }, 1, 1]);
	recordExampleCases(
		{
			unitId: 'hub.function.hub-projection-cache',
			symbol: 'hubProjectionCache',
			state: 'recovers-when-the-cached-projection-no-longer-validates',
			evidence: 'examples-cases',
			file: 'recovers-when-the-cached-projection-no-longer-validates.json'
		},
		[
			{
				name: 'rejected cached JSON is removed and fresh value stored',
				input: { cached: { name: 'stale' } },
				output: { actual, loads, cachedEntries: fixture.entries.size }
			}
		]
	);
});
