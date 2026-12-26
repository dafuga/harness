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
