import { expect, test } from 'vitest';
import {
	readPartsDetail,
	readPartsList,
	readPartsOverview
} from '../../src/components/projects-sessions/hubProjectPartsClient';
import type { ExplorerOverview } from '../../src/components/projects-sessions/hubProjectPartsClient.types';
import type { BrowserApi } from '../../src/utils/browserApi';
import {
	actor,
	commit,
	outsider,
	project,
	projectionFixture,
	unit
} from '../support/projectionFixture';

const base = 'https://fixture.example/api/projects/' + project.id + '/parts';
const encode = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

function addFactoryFactory(f: ReturnType<typeof projectionFixture>) {
	f.files.set(
		'designs/factories/PartsFixtureFactory/factory.json',
		encode({
			schemaVersion: 1,
			name: 'PartsFixtureFactory',
			summary: 'Fixture factory for parts API tests',
			steps: [
				{
					id: 'check',
					summary: 'Check fixture',
					kind: 'code',
					inputs: ['request'],
					outputs: ['checked'],
					mock: { mode: 'noop' }
				}
			],
			interface: {
				inputs: [{ name: 'request', type: 'string' }],
				outputs: [{ name: 'checked', type: 'string' }]
			}
		})
	);
}

test('parts overview requires a signed-in project member and a pinned commit', async () => {
	const f = projectionFixture();
	f.setActor(null);
	expect((await f.controller.handle(new Request(base + '/overview?commit=' + commit))).status).toBe(
		401
	);
	f.setActor(outsider);
	expect((await f.controller.handle(new Request(base + '/overview?commit=' + commit))).status).toBe(
		403
	);
	f.setActor(actor);
	expect((await f.controller.handle(new Request(base + '/overview'))).status).toBe(400);
	expect(
		(await f.controller.handle(new Request(base + '/overview?commit=not-a-commit'))).status
	).toBe(400);
});

test('member reads overview, pages list and page detail from the real catalog', async () => {
	const f = projectionFixture();
	addFactoryFactory(f);
	const overview = await f.controller.handle(new Request(base + '/overview?commit=' + commit));
	expect(overview.status).toBe(200);
	const body = (await overview.json()) as ExplorerOverview;
	expect(body).toMatchObject({ schema: 1, projectId: project.id, commit });
	expect(body.counts.pages).toBe(1);
	expect(body.counts.factories).toBe(1);

	const pages = await f.controller.handle(new Request(base + '/pages?commit=' + commit));
	expect(pages.status).toBe(200);
	const list = (await pages.json()) as { id: string }[];
	expect(list.map((p) => p.id)).toContain(unit.id);

	const detail = await f.controller.handle(
		new Request(base + '/pages/' + encodeURIComponent(unit.id) + '?commit=' + commit)
	);
	expect(detail.status).toBe(200);
	const page = (await detail.json()) as {
		id: string;
		contract: { inputs: unknown[] };
		states: unknown[];
		componentsUsed: unknown[];
	};
	expect(page.id).toBe(unit.id);
	expect(Array.isArray(page.contract.inputs)).toBe(true);
	expect(Array.isArray(page.states)).toBe(true);
	expect(Array.isArray(page.componentsUsed)).toBe(true);
});

test('factory list and detail come from committed factory definitions only', async () => {
	const f = projectionFixture();
	addFactoryFactory(f);
	const list = (await (
		await f.controller.handle(new Request(base + '/factories?commit=' + commit))
	).json()) as { id: string; stepCount: number }[];
	expect(list).toEqual([expect.objectContaining({ id: 'PartsFixtureFactory', stepCount: 1 })]);
	const detail = await f.controller.handle(
		new Request(base + '/factories/PartsFixtureFactory?commit=' + commit)
	);
	expect(detail.status).toBe(200);
	const factory = (await detail.json()) as {
		steps: { id: string; mockMode: string | null }[];
		interface: { inputs: { name: string }[] };
	};
	expect(factory.steps).toEqual([expect.objectContaining({ id: 'check', mockMode: 'noop' })]);
	expect(factory.interface.inputs).toEqual([{ name: 'request', type: 'string' }]);
});

test('unknown sections and part ids fail closed; parts reads are GET-only', async () => {
	const f = projectionFixture();
	expect((await f.controller.handle(new Request(base + '/widgets?commit=' + commit))).status).toBe(
		404
	);
	expect(
		(await f.controller.handle(new Request(base + '/pages/no.such.page?commit=' + commit))).status
	).toBe(404);
	expect(
		(await f.controller.handle(new Request(base + '/pages/%2e%2e%2fsecret?commit=' + commit)))
			.status
	).toBe(404);
	const post = await f.controller.handle(
		new Request(base + '/overview?commit=' + commit, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		})
	);
	expect(post.status).toBe(405);
});

test('typed client builds encoded paths and never synthesizes data on refusal', async () => {
	const calls: [string, unknown][] = [];
	const api = {
		get: async (path: string, query?: Record<string, string>) => {
			calls.push([path, query]);
			return { schema: 1 };
		},
		send: async () => ({}),
		media: async () => ({ bytes: new Uint8Array(), mediaType: '' }),
		bytes: async () => new Uint8Array()
	} as unknown as BrowserApi;
	await readPartsOverview(api, project.id, commit);
	await readPartsList(api, project.id, 'pages', commit);
	await readPartsDetail(api, project.id, 'pages', unit.id, commit);
	expect(calls).toEqual([
		[`/api/projects/${project.id}/parts/overview`, { commit }],
		[`/api/projects/${project.id}/parts/pages`, { commit }],
		[`/api/projects/${project.id}/parts/pages/${unit.id}`, { commit }]
	]);

	const refused = {
		...api,
		get: async () => {
			throw Object.assign(new Error('refused'), { status: 403, code: 'forbidden' });
		}
	} as unknown as BrowserApi;
	await expect(readPartsOverview(refused, project.id, commit)).rejects.toThrow('refused');
});
