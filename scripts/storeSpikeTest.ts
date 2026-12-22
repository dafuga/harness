import { seedRows } from './querySpike';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { resource } from '../packages/engine/src/runtime.ts';
import { plansStore, trialFactory } from './plansSpikeFixture';
import type { Scope } from '../packages/engine/src/index.ts';
const data = new Map<string, string>();
const open = () => ({
	getItem: (k: string) => data.get(k) ?? null,
	setItem: (k: string, v: string) => {
		data.set(k, v);
	}
});
const scope: Scope = { source: 'design', owner: 'mock-owner', workspace: 'a' };
const seed = seedRows([
	{ id: 'a', p: 'test', m: 'owner', t: 'sample', s: 'todo', st: [], d: 'text' }
]);
const store = plansStore(open);
store.seed(scope, seed);
assert.equal(get(store).status, 'ready');
const offline = plansStore(open);
await offline.load(scope);
assert.deepEqual(get(offline), { status: 'offline', data: seed });
await offline.load({ ...scope, workspace: 'b' });
assert.equal(get(offline).status, 'unavailable');
await offline.load({ ...scope, source: 'factory' });
assert.equal(get(offline).status, 'unavailable');
await offline.load({ ...scope, owner: 'other' }, async () => {
	throw Error('should not read');
});
assert.equal(get(offline).status, 'refused');
const factoryScope = { ...scope, source: 'factory' } as const;
await offline.load(factoryScope, async () => (await trialFactory(seed).run()).rows);
assert.deepEqual(get(offline).data, seed);
await offline.load(factoryScope, async () => []);
assert.deepEqual(get(offline).data, []);
await offline.load(factoryScope);
assert.deepEqual(get(offline).data, []);
await offline.load(scope, async () => [{}]);
assert.equal(get(offline).status, 'unavailable');
let finish!: (data: unknown) => void;
const old = store.load(scope, () => new Promise((resolve) => (finish = resolve)));
await store.load(factoryScope, async () => []);
finish(seed);
await old;
assert.deepEqual(get(store).data, []);
const denied = resource({
	dataset: 'test',
	version: 1,
	open,
	validate: String,
	authorize: () => false
});
let reads = 0;
await denied.load(scope, async () => reads++);
assert.equal(reads, 0);
console.log(
	'Seed, offline restore, factory replacement, invalid records, scope isolation and late response passed'
);
