import type { Invitation } from 'collaboration';
import { expect, test } from 'vitest';
import {
	actor,
	commit,
	outsider,
	project,
	projectionFixture,
	unit
} from '../support/projectionFixture';
import { designFixture } from '../support/designFixture';

const base = 'https://fixture.example/api/projects';
const query = new URLSearchParams({ entityId: unit.id, commit, branch: 'feat/a/b' });
const source =
	'source?' + query + '&path=packages/desktop/src/routes/harness/[...path]/%2Bpage.svelte';
function request(route: string, body?: unknown, method = 'POST') {
	return new Request(
		base + '/' + project.id + '/' + route,
		body === undefined
			? {}
			: {
					method,
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				}
	);
}

test('the session and repository grant govern listing, invitation, acceptance and revocation', async () => {
	const f = projectionFixture();
	const handle = (r: Request) => f.controller.handle(r);
	f.setActor(null);
	expect((await handle(request(source))).status).toBe(401);
	f.setActor(outsider);
	expect(await (await handle(new Request(base))).json()).toEqual([]);
	expect((await handle(request('members'))).status).toBe(403);
	f.setActor(actor);
	const invite = { email: outsider.email, role: 'viewer' };
	expect((await handle(request('invitations', { ...invite, projectId: 'other' }))).status).toBe(
		400
	);
	const created = await handle(request('invitations', invite));
	expect(created.status).toBe(201);
	const { id, code } = (await created.json()) as Invitation;
	f.setActor(outsider);
	const accept = 'invitations/' + id + '/accept';
	expect((await handle(request(accept, { code: 'wrong' }))).ok).toBe(false);
	expect((await handle(request(accept, { code }))).status).toBe(200);
	expect(await (await handle(new Request(base))).json()).toMatchObject([
		{ id: project.id, role: 'viewer', sourceRepository: project.sourceRepository }
	]);
	expect((await handle(request('invitations', invite))).status).toBe(403);
	expect((await handle(request(source))).status).toBe(200);
	f.setActor(actor);
	expect(await (await handle(request('members'))).json()).toHaveLength(2);
	const member = 'members/' + encodeURIComponent(outsider.id);
	expect((await handle(request(member + '/extra', {}, 'DELETE'))).ok).toBe(false);
	expect((await handle(request(member, {}, 'DELETE'))).status).toBe(200);
	f.setActor(outsider);
	expect((await handle(request(source))).status).toBe(403);
});

test('source is owned and pinned even when the repository resolves a different commit', async () => {
	const f = projectionFixture();
	const read = (route: string) => f.controller.handle(request(route));
	expect(await (await read(source)).json()).toMatchObject({ text: '<h1>Harness</h1>' });
	expect((await read('source?' + query + '&path=unowned')).status).toBe(403);
	expect((await read(source + '&commit=' + commit)).status).toBe(400);
	const resolve = f.source.resolve;
	f.source.resolve = async (repo) => resolve(repo, '9'.repeat(40));
	expect((await read(source)).status).toBe(409);
});

test('Explorer returns measured size, explicit missing speed and only the attested screenshot', async () => {
	const f = await designFixture();
	const read = (route: string) => f.controller.handle(request(route));
	const detail = await read('entity?' + query);
	expect(await detail.json()).toMatchObject({
		size: { available: true },
		performance: { available: false, text: 'Not measured' },
		versions: [{ images: [{ sha256: f.hash }] }]
	});
	const image = 'image?' + query + '&version=v001&sha256=' + f.hash;
	const png = await read(image);
	expect(png.headers.get('content-type')).toBe('image/png');
	expect(new Uint8Array(await png.arrayBuffer())).toEqual(f.png);
	expect((await read(image.replace('v001', 'v002'))).ok).toBe(false);
	f.setActor(outsider);
	expect((await read(image)).status).toBe(403);
});

test('project creation requires a typed repository and returns the authorized repository', async () => {
	const f = projectionFixture();
	const create = (repositoryId: unknown) =>
		f.controller.handle(
			new Request(base, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: 'Second', repositoryId, actor: outsider })
			})
		);
	expect((await create('1')).status).toBe(400);
	const response = await create(1);
	expect(response.status).toBe(201);
	expect(await response.json()).toMatchObject({
		name: 'Second',
		ownerId: actor.id,
		sourceRepository: project.sourceRepository
	});
});

test('snapshot and registry preserve revision controls and refuse missing branches', async () => {
	const f = projectionFixture();
	const read = (route: string) => f.controller.handle(request(route));
	expect((await read('snapshot?branch=missing')).status).toBe(404);
	expect((await read('snapshot?commit=main')).status).toBe(400);
	expect(await (await read('snapshot?' + query)).json()).toMatchObject({
		writable: false,
		revision: { commit, branch: 'feat/a/b' }
	});
	expect(await (await read('registry?commit=' + commit)).json()).toMatchObject({
		commit,
		units: [{ id: unit.id }]
	});
});
