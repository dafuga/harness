import { expect, test } from 'vitest';
import { PrototypesFactory } from '../src/lib/factories/PrototypesFactory';
import { PrototypesServerFactory } from '../src/lib/factories/PrototypesServerFactory';
import { serveExploreParts } from '../src/lib/factories/serveExploreApi';
import type { LiveProjectPartsSnapshot } from '../src/lib/explorer/readLiveProjectParts.types';
import type { HubApiRuntime } from '../src/utils/networking-security/hubRuntime';
import {
	catalogParts,
	explorerParts,
	filterParts
} from '../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory';
import { readPrototype } from '../../reports/src/lib/projects-sessions/hub-home/prototypeReview';
import type { ProjectSnapshot } from '../../desktop/src/models/development-tooling/Desktop.types';
import { designFixture } from './support/designFixture';
import { actor, commit, outsider, project, unit } from './support/projectionFixture';

const origin = 'https://fixture.example';

function seedUnits(f: Awaited<ReturnType<typeof designFixture>>) {
	const parentUnit = {
		...unit,
		id: 'page.parent',
		title: 'Parent',
		owns: { source: ['src/pages/parent/Parent.svelte'], symbols: ['Parent'] },
		composition: { level: 'page', uses: [] },
		dependencies: [{ unit: unit.id, via: 'import', origin: 'derived' }]
	};
	const serviceUnit = {
		...unit,
		id: 'service.jobs',
		kind: 'service',
		title: 'Jobs',
		owns: { source: ['src/services/jobs.ts'], symbols: ['Jobs'] },
		composition: undefined,
		dependencies: []
	};
	f.files.set('specification/units/page.parent.json', f.json(parentUnit));
	f.files.set('specification/units/service.jobs.json', f.json(serviceUnit));
	const servicePath = 'src/services/jobs';
	f.files.set(
		servicePath + '/plan.json',
		f.json({
			...f.plan,
			unitId: serviceUnit.id,
			category: 'service',
			slug: 'jobs',
			path: servicePath
		})
	);
	f.files.set(
		servicePath + '/designs/v001/design.json',
		f.json({ ...f.design, unitId: serviceUnit.id })
	);
	f.files.set(
		servicePath + '/designs/v001/prompt.md',
		f.files.get(f.path + '/designs/v001/prompt.md')!
	);
	f.files.set(servicePath + '/designs/v001/default-desktop.png', f.png);
}

async function interopFixture() {
	const f = await designFixture();
	seedUnits(f);
	const runtime: HubApiRuntime = {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => ({ api: f.api, projection: f.projection })
	};
	const prototypes = new PrototypesServerFactory(runtime);
	const route: typeof fetch = async (input, init) => {
		const target = input instanceof Request ? input.url : String(input);
		const url = new URL(target, origin);
		const req = new Request(url, {
			method: init?.method ?? 'GET',
			headers: { origin, ...(init?.headers as Record<string, string> | undefined) },
			body: init?.body
		});
		if (url.pathname.startsWith('/api/prototypes/')) {
			const plan = decodeURIComponent(url.pathname.slice('/api/prototypes/'.length));
			return prototypes.serve(req, plan);
		}
		return f.controller.handle(req);
	};
	const client = new PrototypesFactory(route);
	const snapshot = async () => {
		const res = await route(origin + '/api/projects/' + project.id + '/snapshot');
		expect(res.status).toBe(200);
		return (await res.json()) as ProjectSnapshot;
	};
	return { ...f, runtime, route, client, snapshot };
}

async function selectionFromSnapshot(f: Awaited<ReturnType<typeof interopFixture>>) {
	const snap = await f.snapshot();
	const part = filterParts(catalogParts(snap), 'Pages', '').find((row) => row.id === unit.id);
	expect(part?.version).toBe('v001');
	expect(snap.project.id).toBe(project.id);
	return {
		projectId: project.id,
		branch: snap.revision.branch,
		commit: snap.revision.commit,
		part: part!.id,
		version: part!.version!
	};
}

test('snapshot, catalogParts, readPrototype, image read and comment write interoperate', async () => {
	const f = await interopFixture();
	const selection = await selectionFromSnapshot(f);
	const review = await readPrototype(selection, f.client);
	expect(review.consumers).toEqual(['page.parent']);
	expect(review.messages).toEqual([]);
	expect(review.images).toHaveLength(1);
	expect(review.comment).toBeTypeOf('function');

	const imageUrl = await review.image(review.images[0]);
	const imageRes = await f.route(origin + imageUrl);
	expect(imageRes.status).toBe(200);
	expect(imageRes.headers.get('content-type')).toBe('image/png');
	expect(new Uint8Array(await imageRes.arrayBuffer())).toEqual(f.png);

	const requestId = crypto.randomUUID();
	await expect(review.comment!('  Needs more room  ', requestId)).resolves.toBe('shared');
	expect(f.records.threads).toHaveLength(1);
	expect(f.records.threads[0]).toMatchObject({
		anchor: {
			entityId: selection.part,
			branch: selection.branch,
			commit: selection.commit,
			version: selection.version
		},
		comments: [{ actor, requestId, text: 'Needs more room' }]
	});

	const reloaded = await readPrototype(selection, f.client);
	expect(reloaded.messages).toMatchObject([{ authorName: actor.name, text: 'Needs more room' }]);
	await reloaded.comment!('Follow up', crypto.randomUUID(), reloaded.messages[0].threadId);
	expect(f.records.threads).toHaveLength(1);
	expect(f.records.threads[0].comments).toHaveLength(2);
});

test('moved tips become read-only and other-branch threads stay hidden', async () => {
	const f = await interopFixture();
	const selection = await selectionFromSnapshot(f);
	const first = await readPrototype(selection, f.client);
	await first.comment!('On feat/a/b', crypto.randomUUID());
	f.records.threads[0].anchor.branch = 'other';
	expect((await readPrototype(selection, f.client)).messages).toEqual([]);

	f.source.branches = async () => [{ name: selection.branch, tip: 'b'.repeat(40) }];
	const stale = await readPrototype(selection, f.client);
	expect(stale.comment).toBeUndefined();
	expect(stale.images).toHaveLength(1);
});

test('viewers never receive a comment writer', async () => {
	const f = await interopFixture();
	const selection = await selectionFromSnapshot(f);
	f.records.members.push({
		projectId: project.id,
		actorId: outsider.id,
		email: outsider.email,
		name: outsider.name,
		role: 'viewer'
	});
	f.setActor(outsider);
	f.runtime.auth.actor = async () => outsider;
	const review = await readPrototype(selection, f.client);
	expect(review.comment).toBeUndefined();
	expect(f.records.threads).toHaveLength(0);
});

test('catalog shows layouts and hides review for drafts and factories', async () => {
	const f = await interopFixture();
	const snap = await f.snapshot();
	const base = snap.entities[0];
	const parts = catalogParts({
		...snap,
		entities: [
			{ ...base, id: 'page.draft', planned: true, latestVersion: 'v001' },
			{ ...base, id: 'factory.jobs', category: 'services', kind: 'factory', latestVersion: 'v001' },
			{ ...base, id: 'layout.shell', category: 'layouts', kind: 'layout', latestVersion: 'v001' }
		]
	});
	expect(parts.map((p) => p.id)).toEqual(['page.draft', 'factory.jobs', 'layout.shell']);
	expect(parts.map((p) => p.version)).toEqual([undefined, undefined, 'v001']);

	const res = await f.client.preview('page.draft', {
		projectId: project.id,
		branch: snap.revision.branch,
		commit,
		version: 'v001'
	});
	expect(res.status).toBe(404);

	const factoryRes = await f.client.preview('service.jobs', {
		projectId: project.id,
		branch: snap.revision.branch,
		commit,
		version: 'v001'
	});
	expect(factoryRes.status).toBe(409);
});

test('live /api/explore payload parses through explorerParts', async () => {
	const response = serveExploreParts();
	expect(response.status).toBe(200);
	const payload = (await response.json()) as LiveProjectPartsSnapshot;
	const parts = explorerParts(payload);
	expect(parts.length).toBe(
		payload.pages.length + payload.components.length + payload.factories.length
	);
	for (const part of parts) {
		if (part.image) expect(part.image).toMatch(/^\/api\/explore\/screenshot\/[a-z0-9-]+\.png$/);
	}
});

test('the published Harness catalog exposes a versioned read-only review for both captures', async () => {
	const payload = (await serveExploreParts().json()) as LiveProjectPartsSnapshot;
	const tasks = explorerParts(payload).find((part) => part.id === 'HubTasksDuetPage');
	expect(Boolean(tasks?.published)).toBe(true);
	const review = tasks!.published!;
	expect(review.images.map((image) => image.viewport)).toEqual(['desktop', 'phone']);
	expect(
		review.images.every((image) => /^[a-f0-9]{64}$/.test(image.sha256) && image.bytes > 0)
	).toBe(true);
	expect(review.comment).toBeUndefined();
	await expect(review.image({ ...review.images[0], sha256: '0'.repeat(64) })).rejects.toThrow();
	expect(
		explorerParts(payload)
			.filter((p) => !p.image)
			.every((p) => !p.published)
	).toBe(true);
});

test('published reviews keep a verified tablet image and reject mismatched paths', async () => {
	const payload = (await serveExploreParts().json()) as LiveProjectPartsSnapshot;
	const page = payload.pages.find((part) => part.name === 'HubTasksDuetPage')!;
	const path = '/api/explore/screenshot/tasks-tablet.png';
	page.screenshots = { ...page.screenshots, tablet: path };
	const image = { ...page.captures![0], viewport: 'tablet', path };
	page.captures!.push(image, { ...image, path: '/api/explore/screenshot/tasks-phone.png' });
	const review = explorerParts(payload).find((part) => part.id === page.name)?.published;
	expect(review?.images.filter((i) => i.viewport === 'tablet')).toEqual([image]);
});
