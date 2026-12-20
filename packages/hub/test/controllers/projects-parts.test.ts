import { canonicalJson } from '../../../../src/utils/development-tooling/canonicalJson';
import { regressionHash } from '../../../../src/utils/regressionHistory';
import { evidenceFixture, project as recordedProject } from '../support/evidenceFixture';
import { json, page, sha256 } from '../support/evidenceRecords';
import { evidenceRef } from '../support/evidenceHistory';
import type { Invitation } from 'collaboration';
import { expect, test } from 'vitest';
import { readProject } from '../../src/lib/factories/ProjectsServerFactory';
import { readParts } from '../../src/lib/factories/PartsServerFactory';
import { hubQuery } from '../../src/routes/api/[...path]/hub-api-controller/hubHttp';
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

function focusedDraft(tip: string, changed: string, tree: string, log: Uint8Array) {
	return {
		schemaVersion: 1,
		phase: 'capture',
		loop: 'navigation',
		status: 'passed',
		exitCode: 0,
		source: { commit: tip, tree, parent: changed },
		units: [page],
		tests: ['titles'],
		inputs: [{ path: 'titles.test.ts', hash: changed }],
		command: 'test titles',
		assertion: 'renders',
		profile: 'fixture',
		startedAt: '2026-10-12T08:00:00Z',
		finishedAt: '2026-10-12T08:01:00Z',
		log: { path: 'output.log', sha256: sha256(log), bytes: log.length },
		measurements: [
			{
				unit: page,
				metric: 'browser-navigation-ms',
				unitOfMeasure: 'ms',
				value: 375,
				method:
					'Whole route Chromium NavigationTiming through loadEventEnd, including shared units without isolated attribution; 1440x900; build fixture.',
				profile: 'fixture',
				workload: 'titles-1440x900',
				target: 'http',
				samples: 1,
				testedRevision: tip,
				artifacts: []
			}
		]
	};
}

function focusedPage() {
	const f = evidenceFixture();
	const { tip, changed } = f.commits;
	const log = new TextEncoder().encode('passed');
	const draft = focusedDraft(tip, changed, f.git.tree(tip), log);
	const id = regressionHash(canonicalJson(draft));
	const record = json({ ...draft, id });
	const manifest = json({ record: sha256(record), log: sha256(log) });
	const path = 'regressions/' + tip + '/' + id;
	const files = new Map([
		[path + '/manifest.json', manifest],
		[path + '/record.json', record],
		[path + '/output.log', log]
	]);
	const head = f.git.commit('focused', files, [f.pins.evidenceRevision]);
	f.git.refs.set(evidenceRef, head);
	const note = {
		schemaVersion: 1,
		kind: 'regression',
		phase: 'capture',
		commit: tip,
		loop: draft.loop,
		record: id,
		evidence: { commit: head, path, manifest: sha256(manifest) }
	} as const;
	f.store.note(tip, [note]);
	return { f, note };
}

test('a focused capture supplies a page reading only while its manifest verifies', async () => {
	const { f, note } = focusedPage();
	async function timing() {
		const response = await f.controller.handle(
			new Request(base + '/' + recordedProject.id + '/snapshot')
		);
		expect(response.status).toBe(200);
		const { entities } = (await response.json()) as {
			entities: { id: string; pageSpeed?: unknown }[];
		};
		return entities.find((row) => row.id === page)?.pageSpeed;
	}
	expect(await timing()).toEqual({ loadSeconds: { Web: 0.375 } });
	f.store.note(
		note.commit,
		[{ ...note, evidence: { ...note.evidence, manifest: '0'.repeat(64) } }],
		true
	);
	expect(await timing()).toBeNull();
});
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
	expect(
		(
			await f.controller.handle(
				new Request(base, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ name: '   ', repositoryId: 1 })
				})
			)
		).status
	).toBe(400);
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
