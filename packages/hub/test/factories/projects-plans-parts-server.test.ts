import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import {
	readPlanDesign,
	readPlanDocument,
	uploadPlanDocument
} from '../../src/lib/factories/PlansServerFactory';
import { parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { storeHome } from '../../src/routes/api/hub-home/homeStore';
import { hubHash } from '../../src/utils/development-tooling/hubJson';
import type { HomeDeps } from '../../src/routes/api/hub-home/homePolicy.types';
import { agent, homeRequest, payload } from '../support/hubHomeFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

test('PlansServerFactory rejects malformed, duplicate and extra ids before reading storage', async () => {
	const f = overviewFixture();
	const get = vi.spyOn(f.bucket, 'get');
	const deps = f.homeDeps();
	const valid = 'a'.repeat(64);
	for (const suffix of ['', '?id=short', `?id=${valid}&id=${valid}`, `?id=${valid}&extra=1`]) {
		const docUrl = new URL('https://hub.example/api/hub-home/doc' + suffix);
		const designUrl = new URL('https://hub.example/api/hub-home/design' + suffix);
		expect((await readPlanDocument(docUrl, deps, OWNER)).status, suffix).toBe(400);
		expect((await readPlanDesign(designUrl, deps, OWNER)).status, suffix).toBe(400);
	}
	expect(get).not.toHaveBeenCalled();
	const putUrl = new URL('https://hub.example/api/hub-home/doc');
	expect(
		(await uploadPlanDocument(new Request(putUrl, { method: 'POST' }), putUrl, deps, OWNER.id))
			.status
	).toBe(405);
	const badUrl = new URL('https://hub.example/api/hub-home/doc?id=' + valid);
	expect(
		(await uploadPlanDocument(new Request(badUrl, { method: 'PUT' }), badUrl, deps, OWNER.id))
			.status
	).toBe(400);
	expect(get).not.toHaveBeenCalled();
});

const askWith = (attachment: Record<string, unknown>) =>
	parseHomePayload({
		...payload,
		openAsks: [
			{
				itemId: 'item-1',
				agentId: 'cos',
				agentName: 'Chief of Staff',
				title: 'Review plan',
				question: 'Review?',
				since: agent.since,
				options: [
					{ label: 'Approve', effect: '', recommended: true },
					{ label: 'Hold', effect: '' }
				],
				attachments: [attachment]
			}
		]
	});

test('serveHubHome routes plan document reads and uploads through PlansServerFactory guards', async () => {
	const f = overviewFixture();
	const doc = { markdown: '# Plan\n\nScoped document body.' };
	const docId = await hubHash(JSON.stringify(doc));
	const home = askWith({
		id: docId,
		kind: 'doc' as const,
		title: 'plan.md',
		bytes: JSON.stringify(doc).length,
		repo: 'dafuga/harness',
		ref: 'b'.repeat(40),
		path: 'specification/plan.md'
	});
	const deps: HomeDeps = { ...f.homeDeps(), db: {} as NonNullable<HomeDeps['db']> };
	await storeHome(deps.bucket!, OWNER.id, home, deps.now);
	const ownerCookie = await f.browser();
	const native = await f.native();
	const call = (method: 'GET' | 'PUT', path: string, auth: object, body?: object) =>
		serveHubHome(homeRequest(method, auth, path, body), deps);
	expect((await call('GET', `/doc?id=${docId}&id=${docId}`, { cookie: ownerCookie })).status).toBe(
		400
	);
	expect(
		(await call('PUT', '/doc', { bearer: native }, { id: 'c'.repeat(64), document: doc })).status
	).toBe(409);
	expect((await call('PUT', '/doc', { bearer: native }, { id: docId, document: doc })).status).toBe(
		200
	);
	const read = await call('GET', `/doc?id=${docId}`, { cookie: ownerCookie });
	expect(read.status).toBe(200);
	expect(await read.json()).toEqual(doc);
	expect((await call('GET', `/doc?id=${docId}`, { cookie: await f.browser(OTHER) })).status).toBe(
		404
	);
});

test('serveHubHome routes plan design reads through PlansServerFactory guards', async () => {
	const f = overviewFixture();
	const designId = 'd'.repeat(64);
	const ref = 'b'.repeat(40);
	const canvas = { name: 'plan-view', title: 'Plan view', boards: [] };
	const loadDesign = vi.fn(async () => canvas);
	const home = askWith({
		id: designId,
		kind: 'design' as const,
		title: 'plan-view',
		bytes: 0,
		url: `https://github.com/dafuga/harness/tree/${ref}/designs/plan-view`
	});
	const deps: HomeDeps = { ...f.homeDeps(), loadDesign };
	await storeHome(deps.bucket!, OWNER.id, home, deps.now);
	const ownerCookie = await f.browser();
	const get = (path: string) =>
		serveHubHome(homeRequest('GET', { cookie: ownerCookie }, path), deps);
	expect((await get(`/design?id=${designId}&id=${designId}`)).status).toBe(400);
	expect((await get(`/design?id=${'e'.repeat(64)}`)).status).toBe(404);
	const design = await get(`/design?id=${designId}`);
	expect(design.status).toBe(200);
	expect(await design.json()).toEqual(canvas);
	expect(loadDesign).toHaveBeenCalledWith(
		expect.objectContaining({ id: OWNER.id }),
		'dafuga/harness',
		ref,
		'plan-view'
	);
});

test('Explore registers Projects, Plans and Parts server factories as Complete with real routes', () => {
	const snapshot = readLiveProjectParts(REPO_ROOT);
	const byName = new Map(snapshot.factories.map((entry) => [entry.name, entry]));
	for (const [name, route] of [
		['ProjectsServerFactory', '/api/projects'],
		['PlansServerFactory', '/api/hub-home/doc'],
		['PartsServerFactory', '/api/projects/[projectId]/snapshot']
	] as const) {
		const factory = byName.get(name);
		expect(factory, `${name} missing`).toBeDefined();
		expect(factory?.status).toBe('Complete');
		expect(factory?.stepCount).toBeGreaterThan(0);
		expect(factory?.contract?.inputs.length).toBeGreaterThan(0);
		expect(factory?.contract?.outputs.length).toBeGreaterThan(0);
		expect(factory?.usedBy).toContain(route);
	}
	for (const [name, route] of [
		['GatewayServerFactory', '/api/[...path]'],
		['SyncServerFactory', '/api/sync/v1/[...path]'],
		['DownloadsServerFactory', '/downloads/[asset]']
	] as const) {
		const owners = snapshot.factories.filter((entry) => entry.usedBy.includes(route));
		expect(owners.map((entry) => entry.name)).toEqual([name]);
	}
});
