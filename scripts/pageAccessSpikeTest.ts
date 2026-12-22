import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import policies from '../designs/page-access.json';
import { pageAccess } from '../packages/engine/src/pageAccess';
const sources = [...new Set(Object.values(policies.pages).flatMap((p) => p.read))];
const endpoint = pageAccess(
	{ ...policies, users: { alice: { plans: ['plans'], settings: ['providers'] } } },
	sources
);
const alice = { actor: 'alice', owner: 'alice' },
	bob = { actor: 'bob', owner: 'bob' };
let reads = 0;
async function load(id: string) {
	reads++;
	return { plans: [id], agents: ['agent'], providers: ['provider'], credential: 'never' };
}
for (const request of [
	{ page: 'plans', owner: 'bob' },
	{ page: 'plans', read: ['agents'] },
	{ page: 'plans', write: ['plans'] },
	{ page: '__proto__' },
	{ page: 'constructor' },
	{ page: 'missing' },
	{ page: 'tasks' }
])
	assert.equal(await endpoint.query(request, alice, load), null);
for (const who of [null, { actor: 'alice', owner: 'bob' }, { actor: '', owner: '' }])
	assert.equal(await endpoint.query({ page: 'plans' }, who, load), null);
assert.equal(reads, 0);
assert.deepEqual((await endpoint.query({ page: 'plans' }, alice, load))?.data, {
	plans: ['alice']
});
assert.deepEqual((await endpoint.query({ page: 'settings' }, alice, load))?.data, {
	providers: ['provider']
});
assert.deepEqual((await endpoint.query({ page: 'plans' }, bob, load))?.data, {
	plans: ['bob'],
	agents: ['agent']
});
assert.throws(() =>
	pageAccess({ ...policies, users: { alice: { plans: ['providers'] } } }, sources)
);
assert.throws(() =>
	pageAccess({ ...policies, pages: { bad: { read: ['credential'], write: [] } } }, sources)
);
const files = readdirSync('designs/engine-pages').filter((f) => f.endsWith('.json'));
for (const file of files) {
	const page = file.slice(0, -5);
	assert(endpoint.authorize({ page }, bob), file);
	const definition = JSON.parse(readFileSync('designs/engine-pages/' + file, 'utf8'));
	if (page === 'plans') assert(!definition.factory);
}
console.log(
	files.length +
		' page policies, independent user grants, projection and refusal before reads passed.'
);
