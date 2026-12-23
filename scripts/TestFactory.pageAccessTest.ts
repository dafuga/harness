// @harness-uid u_4qiwdh6dah
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import policies from '../designs/page-access.json';
import registry from '../designs/page-operations.json';
import { pageOperations, pageAccess } from '../packages/engine/src/lib/development-tooling/pageAccess';
const sources = [...new Set(Object.values(policies.pages).flatMap((p) => p.read))];
const endpoint = pageAccess(
	{ ...policies, users: { alice: { plans: ['plans'], settings: ['providers'] } } },
	sources,
	registry.operations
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
	pageAccess(
		{ ...policies, users: { alice: { plans: ['providers'] } } },
		sources,
		registry.operations
	)
);
assert.throws(() =>
	pageAccess(
		{ ...policies, pages: { bad: { read: ['credential'], write: [] } } },
		sources,
		registry.operations
	)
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

const wire = pageOperations(registry.operations);
assert.deepEqual(endpoint.authorize({ page: 'plans' }, alice)?.write, []);
assert.deepEqual(endpoint.authorize({ page: 'plans' }, alice)?.queries, []);
assert.equal(files.length, Object.keys(registry.pages).length);
for (const [page, config] of Object.entries(registry.pages)) {
	const access = endpoint.authorize({ page }, bob)!;
	assert(access && readFileSync(config.entry).length > 0);
	for (const name of [...access.queries, ...access.write]) {
		const op = registry.operations[name as keyof typeof registry.operations];
		const path = op.path.replace(/:[a-zA-Z]+/g, 'sample');
		const url = wire.encode(page, op.method, path);
		assert.deepEqual(wire.decode(url, op.method), { page, operation: name, target: path });
		assert.equal(wire.decode(url, op.method === 'POST' ? 'GET' : 'POST'), null);
		url.append('page', page);
		assert.equal(wire.decode(url, op.method), null);
	}
}
for (const invalid of [
	'page=app&operation=apps&arg.project=..',
	'page=app&operation=apps&arg.project=x%2Fy',
	'page=app&operation=apps&arg.project=x&owner=b',
	'page=app&operation=__proto__',
	'page=prototype&operation=review&arg.part=imports'
])
	assert.equal(wire.decode(new URLSearchParams(invalid), 'GET'), null);
assert.throws(() =>
	pageAccess(
		{ ...policies, pages: { home: { read: [], write: ['devices'] } } },
		sources,
		registry.operations
	)
);
console.log('Page operations, user restrictions, method and parameter checks passed');

import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configurePage, configureDatabase } from './UIBuildFactory.workspace';
const copy = mkdtempSync(join(tmpdir(), 'harness-grants-'));
try {
	mkdirSync(join(copy, 'designs'));
	for (const file of ['database', 'page-operations', 'page-access']) {
		const name = 'designs/' + file + '.json';
		copyFileSync(name, join(copy, name));
	}
	const configure = (page: string, options: Parameters<typeof configurePage>[2]) =>
		configurePage(copy, page, options);
	const field = 'tasks.status';
	assert.throws(() => configureDatabase(copy, field, { read: 'owner', apply: true }));
	assert.throws(() => configure('tasks', { records: 'read.tasks.status', apply: true }));
	configureDatabase(copy, field, {
		read: 'owner',
		write: 'role.editor',
		on: 'added,changed,deleted',
		factory: 'HomeServerFactory',
		apply: true
	});
	configureDatabase(copy, undefined, { account: 'a', roles: 'editor', apply: true });
	const original = readFileSync(join(copy, 'designs/page-access.json'), 'utf8');
	configure('tasks', { records: 'read.tasks.status' });
	assert.equal(readFileSync(join(copy, 'designs/page-access.json'), 'utf8'), original);
	configure('tasks', { records: 'read.tasks.status,write.tasks.status', apply: true });
	configure('tasks', { user: 'a', records: 'read.tasks.status', apply: true });
	assert.throws(() => configure('tasks', { user: 'a', records: 'read.tasks.secret', apply: true }));
	assert.throws(() => configure('tasks', { user: '__proto__', read: 'none', apply: true }));
	assert.throws(() => configure('tasks', { user: 'a', read: 'notRegistered', apply: true }));
	assert.equal(configure('settings', { user: 'a' }).grants, null);
	const dir = join(copy, 'packages/hub/src/routes/api/example');
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, '+server.ts'), 'export const GET = handler;');
	const options = { bind: 'example', method: 'GET', route: '/api/example', apply: true };
	assert.throws(() => configure('settings', options));
	assert.throws(() =>
		configure('settings', { ...options, route: '/api/auth/status', queries: 'example' })
	);
	configure('settings', { ...options, queries: 'example' });
	assert.deepEqual(configure('settings', {}).grants.queries, ['example']);
	console.log('Field, operation, account and permission configuration passed in isolated files.');
} finally {
	rmSync(copy, { recursive: true, force: true });
}
