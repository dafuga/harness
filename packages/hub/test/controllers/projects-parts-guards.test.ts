import { expect, test } from 'vitest';
import { readProject } from '../../src/lib/factories/ProjectsServerFactory';
import { readParts } from '../../src/lib/factories/PartsServerFactory';
import { hubQuery } from '../../src/routes/api/[...path]/hub-api-controller/hubHttp';
import { actor, commit, project, projectionFixture, unit } from '../support/projectionFixture';

const base = 'https://fixture.example/api/projects';
const query = new URLSearchParams({ entityId: unit.id, commit, branch: 'feat/a/b' });
function request(route: string, body?: unknown, method = 'POST') {
	return new Request(
		`${base}/${project.id}/${route}`,
		body === undefined
			? {}
			: {
					method,
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				}
	);
}

test('Projects and Parts handlers enforce methods, non-empty ids, page bounds and snapshot commits', async () => {
	const f = projectionFixture();
	const direct = (path: string, method = 'GET') => ({
		api: f.api,
		projection: f.projection,
		actor,
		projectId: project.id,
		request: new Request(base + '/' + project.id + '/' + path, { method })
	});
	expect((await readProject(direct('members', 'POST'), 'members')).status).toBe(405);
	expect((await readProject(direct('unknown'), 'unknown')).status).toBe(404);
	expect((await readParts(direct('snapshot', 'POST'), 'snapshot', hubQuery)).status).toBe(405);
	const empty = new Request(base, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ name: '   ', repositoryId: 1 })
	});
	expect((await f.controller.handle(empty)).status).toBe(400);
	expect((await f.controller.handle(request('invitations/%20/accept', { code: 'x' }))).status).toBe(
		400
	);
	expect((await f.controller.handle(request('members/%20', {}, 'DELETE'))).status).toBe(400);
	for (const badPage of ['0', '-1', 'abc', '1.5', '1&page=2']) {
		expect(
			(await f.controller.handle(request('history?' + query + '&page=' + badPage))).status,
			badPage
		).toBe(400);
	}
	const original = f.projection.snapshot.bind(f.projection);
	f.projection.snapshot = async (a, id, q) => {
		const snap = await original(a, id, q);
		return { ...snap, revision: { ...snap.revision, commit: '9'.repeat(40) } };
	};
	expect((await f.controller.handle(request('snapshot?commit=' + commit))).status).toBe(409);
});
