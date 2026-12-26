// @harness-uid u_ykmcto3753
import assert from 'node:assert/strict';
import { resolveQuery, seedRows } from './DesignFactory.query';
const pageQuery = {
	operation: 'plans',
	select: ['id', 'title', 'description', 'steps', 'screenshotCount', 'commentCount']
};
const owner = {
	actor: 'mock-owner',
	owner: 'mock-owner',
	workspace: 'plans',
	grants: ['plans:read', 'plans:detail']
};
let reads = 0;
const source = async () => {
	reads++;
	return seedRows([
		{
			id: 'id',
			p: 'example',
			m: 'agent',
			s: 'todo',
			t: 'title',
			d: 'private description',
			st: [['private step', 0]],
			shots: ['private URL'],
			cm: ['private text'],
			metadata: 'private'
		}
	]);
};
for (const principal of [
	null,
	{ ...owner, actor: 'intruder' },
	{ ...owner, workspace: 'other' },
	{ ...owner, grants: ['plans:read'] },
	{ ...owner, grants: [] }
]) {
	const result = await resolveQuery(pageQuery, principal, source);
	assert.equal(result.status, principal ? 403 : 401);
	assert(!('data' in result));
}
for (const request of [
	{ ...pageQuery, owner: 'mock-owner' },
	{
		operation: 'write',
		select: ['id', 'title', 'screenshotCount', 'commentCount', 'stepProgress']
	},
	{ ...pageQuery, select: ['secrets'] }
]) {
	assert.equal((await resolveQuery(request, owner, source)).status, 400);
}
assert.equal(reads, 0);
const publicData = await resolveQuery(
	{
		operation: 'plans',
		select: ['id', 'title', 'screenshotCount', 'commentCount', 'stepProgress']
	},
	{ ...owner, grants: ['plans:read'] },
	source
);
assert.equal(publicData.status, 200);
assert(!JSON.stringify(publicData).includes('private'));
assert.deepEqual(publicData.data[0]!.stepProgress, { done: 0, total: 1 });
const detail = await resolveQuery(pageQuery, owner, source);
assert.equal(detail.status, 200);
assert(JSON.stringify(detail).includes('private step'));
assert(!JSON.stringify(detail).includes('private URL'));
assert.equal(reads, 2);
console.log(
	'Query selection, scope, roles, malformed requests, field disclosure and zero reads on denial passed'
);
