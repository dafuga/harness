import { expect, test, vi } from 'vitest';
import {
	collection,
	listProjects,
	manageMembers,
	readProject
} from '../../src/lib/factories/ProjectsServerFactory';
import { actor, project, projectionFixture } from '../support/projectionFixture';

const address = `https://fixture.example/api/projects/${project.id}`;
const nobody = { ...actor, id: '   ' };

function context(method = 'GET', as = actor) {
	const f = projectionFixture();
	return {
		api: f.api,
		projection: f.projection,
		actor: as,
		projectId: project.id,
		request: new Request(address, {
			method,
			headers: { 'content-type': 'application/json' },
			...(method === 'POST' && { body: JSON.stringify({ name: ' New ', repositoryId: 1 }) })
		})
	};
}

test('a caller without an id is refused on every entry before anything is read', async () => {
	const unread = () => {
		throw new Error('read');
	};
	const answers = [
		await listProjects({ connect: unread } as never, nobody),
		await collection(context('POST', nobody)),
		await readProject(context('GET', nobody), ''),
		await manageMembers(context('POST', nobody), { parts: ['invitations'], body: {} })
	];
	for (const answer of answers) {
		expect(answer.status).toBe(401);
		expect(await answer.json()).toEqual({ error: 'session-required' });
	}
});

test('a read answers privately and only for the project asked for', async () => {
	const read = await readProject(context(), '');
	expect(read.status).toBe(200);
	expect(read.headers.get('cache-control')).toBe('private, no-store');
	expect(read.headers.get('referrer-policy')).toBe('no-referrer');
	const other = { ...context(), projectId: '00000000-0000-4000-8000-000000000000' };
	other.api = { ...other.api, getProject: () => context().api.getProject(actor, project.id) };
	const executor = { available: vi.fn(), execute: vi.fn(), revoke: vi.fn() };
	const refused = await readProject({ ...other, executor }, '');
	expect(executor.available).not.toHaveBeenCalled();
	expect(refused.status).toBe(503);
	expect(await refused.json()).toEqual({ error: 'unavailable' });
});

test('the role refusal of the store is passed through, also when the request is repeated', async () => {
	const c = context('DELETE');
	c.api = {
		...c.api,
		removeMember: async () => {
			throw Object.assign(new Error('no'), { code: 'forbidden' });
		}
	};
	const remove = () => manageMembers(c, { parts: ['members', 'other'], body: {} });
	await expect(remove()).rejects.toMatchObject({ code: 'forbidden' });
	await expect(remove()).rejects.toMatchObject({ code: 'forbidden' });
});

test('project creation confirms the repository, owner and normalized name', async () => {
	const result = await collection(context('POST'));
	expect(result.status).toBe(201);
	expect(await result.json()).toMatchObject({
		name: 'New',
		ownerId: actor.id,
		role: 'owner',
		sourceRepository: { id: 1 }
	});
	const created = { ...project, name: 'New' };
	for (const change of [
		{ id: ' ' },
		{ ownerId: 'other' },
		{ role: 'viewer' as const },
		{ name: 'Other' },
		{ sourceRepository: { ...project.sourceRepository, id: 2 } }
	]) {
		const c = context('POST');
		c.api.createProject = async () => ({ ...created, ...change });
		const response = await collection(c);
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: 'unavailable' });
	}
});
