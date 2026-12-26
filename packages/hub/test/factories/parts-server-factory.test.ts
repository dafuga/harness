import { expect, test, vi } from 'vitest';
import { readParts } from '../../src/lib/factories/PartsServerFactory';
import { hubQuery } from '../../src/routes/api/[...path]/hub-api-controller/hubHttp';
import { actor, commit, project, projectionFixture, unit } from '../support/projectionFixture';

const reads = [
	'registry',
	'snapshot',
	'entity',
	'history',
	'source',
	'messages',
	'threads',
	'image'
];
const query = new URLSearchParams({ entityId: unit.id, commit });

function context(operation: string, as = actor) {
	const f = projectionFixture();
	const address = `https://fixture.example/api/projects/${project.id}/${operation}?${query}`;
	return {
		api: f.api,
		projection: f.projection,
		actor: as,
		projectId: project.id,
		request: new Request(address)
	};
}

test('nothing is read for a caller without an id or one who cannot open the project', async () => {
	for (const operation of reads) {
		const nobody = context(operation, { ...actor, id: ' ' });
		expect((await readParts(nobody, operation, hubQuery)).status, operation).toBe(401);

		const stranger = context(operation, { ...actor, id: 'stranger' });
		const refused = Object.assign(new Error('no'), { code: 'forbidden' });
		stranger.api = { ...stranger.api, getProject: () => Promise.reject(refused) };
		const read = vi.fn();
		stranger.projection = new Proxy(stranger.projection, { get: () => read });
		for (const attempt of [1, 2])
			await expect(
				readParts(stranger, operation, hubQuery),
				`${operation} ${attempt}`
			).rejects.toBe(refused);
		expect(read).not.toHaveBeenCalled();
	}
});

test('a source answer is private and only for the path asked for', async () => {
	const c = context('source');
	const answer = async (path: string) => {
		c.projection.source = async () => ({ path, text: 'x' });
		return readParts(c, 'source', hubQuery);
	};
	const same = await answer('');
	expect(same.status).toBe(200);
	expect(same.headers.get('cache-control')).toBe('private, no-store');
	expect((await answer('other.ts')).status).toBe(503);
});

test('a different open project cannot authorize any part read', async () => {
	for (const operation of reads) {
		const c = context(operation);
		const read = vi.fn();
		c.api.getProject = async () => ({ ...project, id: 'other' });
		c.api.listThreads = read;
		c.projection = new Proxy(c.projection, { get: () => read });
		await expect(readParts(c, operation, hubQuery)).rejects.toMatchObject({ code: 'forbidden' });
		expect(read).not.toHaveBeenCalled();
	}
});

test('thread receipts match every anchor, including the source commit', async () => {
	const c = context('threads');
	const anchor = {
		branch: 'main',
		entityId: unit.id,
		commit,
		version: null,
		imageSha256: null,
		state: null,
		viewport: null,
		region: null
	};
	const thread = {
		projectId: project.id,
		id: 'first',
		anchor,
		comments: [],
		collaborationCommit: 'f'.repeat(40)
	};
	const read = () => readParts(c, 'threads', hubQuery);
	c.api.listThreads = async () => [thread];
	expect(await (await read()).json()).toEqual([thread]);
	for (const change of [
		{ projectId: 'other' },
		{ anchor: { ...anchor, entityId: 'other.part' } },
		{ anchor: { ...anchor, commit: thread.collaborationCommit } }
	]) {
		c.api.listThreads = async () => [thread, { ...thread, id: 'second', ...change }];
		const refused = await read();
		expect(refused.status).toBe(503);
		expect(await refused.json()).toEqual({ error: 'unavailable' });
	}
});

test('snapshot checks both the projection and the refreshed membership before asking the executor', async () => {
	const c = context('snapshot');
	const executor = { available: vi.fn(), execute: vi.fn(), revoke: vi.fn() };
	const read = () => readParts({ ...c, executor }, 'snapshot', hubQuery);
	const snapshot = await c.projection.snapshot(actor, project.id, {
		branch: 'feat/a/b',
		commit: null
	});
	const other = { ...project, id: 'other' };
	c.projection.snapshot = async () => ({
		...snapshot,
		project: { ...snapshot.project, id: other.id }
	});
	expect((await read()).status).toBe(503);
	c.projection.snapshot = async () => snapshot;
	c.api.getProject = vi.fn().mockResolvedValueOnce(project).mockResolvedValue(other);
	await expect(read()).rejects.toMatchObject({ code: 'forbidden' });
	expect(executor.available).not.toHaveBeenCalled();
});
