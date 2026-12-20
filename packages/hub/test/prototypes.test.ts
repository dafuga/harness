import { expect, test, vi } from 'vitest';
import { PrototypesServerFactory } from '../src/lib/factories/PrototypesServerFactory';
import { PrototypesFactory } from '../src/lib/factories/PrototypesFactory';
import { designFixture } from './support/designFixture';
import { actor, commit, project, unit, outsider } from './support/projectionFixture';
import type { HubApiRuntime } from '../src/utils/networking-security/hubRuntime';

const origin = 'https://fixture.example';
const scope = { projectId: project.id, branch: 'feat/a/b', commit, version: 'v001' };
const url = origin + '/api/prototypes/' + unit.id + '?' + new URLSearchParams(scope);
const comment = { action: 'comment', text: 'Widen the label' };
const apply = { action: 'apply', approved: true, provider: 'codex', model: 'fixture-model' };

async function fixture(approved = true) {
	const f = await designFixture();
	if (approved)
		f.files.set(
			f.path + '/designs/approvals/fixture.json',
			f.json({
				id: crypto.randomUUID(),
				unitId: unit.id,
				version: scope.version,
				images: f.design.images,
				contractHash: f.plan.contractHash,
				approvedAt: f.plan.createdAt,
				notesSha256: null
			})
		);
	const execute = vi.fn().mockResolvedValue({ runId: 'run' });
	const runtime: HubApiRuntime = {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => ({ api: f.api, projection: f.projection }),
		agent: { available: async () => true, execute, revoke: async () => {} }
	};
	const factory = new PrototypesServerFactory(runtime);
	const get = () => factory.serve(new Request(url), unit.id);
	const preview = async () => {
		const r = await get();
		expect(r.status).toBe(200);
		return ((await r.json()) as { preview: string }).preview;
	};
	const post = (body: object, from = origin) =>
		factory.serve(
			new Request(url, {
				method: 'POST',
				headers: { origin: from, 'content-type': 'application/json' },
				body: JSON.stringify({ ...scope, requestId: crypto.randomUUID(), ...body })
			}),
			unit.id
		);
	const start = async () => {
		const r = await post({ ...comment, preview: await preview() });
		expect(r.status).toBe(201);
		return { threadId: f.records.threads[0].id, preview: await preview() };
	};
	return { ...f, get, post, start, preview, runtime, execute };
}

test('real collaboration persists the signed actor and exact version, serializes replies and invalidates approval', async () => {
	const f = await fixture();
	const first = await f.start();
	expect(f.records.threads[0]).toMatchObject({
		anchor: { entityId: unit.id, branch: scope.branch, commit, version: scope.version },
		comments: [{ actor, text: comment.text }]
	});
	expect((await f.post({ ...comment, ...first, text: 'More room' })).status).toBe(201);
	expect((await f.post({ ...apply, ...first })).status).toBe(409);
	expect((await f.post({ ...comment, ...first })).status).toBe(409);
	expect(f.records.threads[0].comments).toHaveLength(2);
	expect(f.execute).not.toHaveBeenCalled();
});

test('explicit approval starts a pinned change through HubAgentController using stored hashes', async () => {
	const f = await fixture();
	const input = await f.start();
	expect((await f.post({ ...apply, ...input, approved: false })).status).toBe(400);
	expect((await f.post({ ...apply, ...input, threadId: crypto.randomUUID() })).status).toBe(409);
	const result = await f.post({ ...apply, ...input });
	expect(result.status).toBe(202);
	expect(f.execute).toHaveBeenCalledTimes(1);
	expect(f.execute.mock.calls[0][0]).toMatchObject({
		actor,
		method: 'startRun',
		payload: {
			revision: { branch: scope.branch, commit },
			input: {
				entityId: unit.id,
				threadId: input.threadId,
				mode: 'change',
				text: expect.stringContaining(comment.text),
				approval: {
					version: scope.version,
					contractHash: f.plan.contractHash,
					imageHashes: [f.hash]
				}
			}
		}
	});
});

test('absent approval, missing executor and missing receipt never claim a run', async () => {
	const unapproved = await fixture(false);
	expect((await unapproved.post({ ...apply, ...(await unapproved.start()) })).status).toBe(409);
	expect(unapproved.execute).not.toHaveBeenCalled();
	const f = await fixture();
	const body = { ...apply, ...(await f.start()) };
	f.execute.mockResolvedValue({});
	expect((await f.post(body)).status).toBe(503);
	f.runtime.agent = undefined;
	expect((await f.post(body)).status).toBe(503);
	expect(f.execute).toHaveBeenCalledTimes(1);
});

test('rejects spoofing, foreign origins, moved tips, offline reads and anonymous requests', async () => {
	const f = await fixture();
	const body = { ...comment, preview: await f.preview() };
	expect((await f.post({ ...body, actor: outsider })).status).toBe(400);
	expect((await f.post(body, 'https://foreign.example')).status).toBe(403);
	expect((await f.post({ ...body, version: 'v002' })).status).toBe(409);
	f.source.branches = async () => [{ name: scope.branch, tip: 'b'.repeat(40) }];
	expect((await f.post(body)).status).toBe(409);
	f.source.branches = async () => {
		throw Error('offline');
	};
	expect((await f.post(body)).status).toBe(503);
	f.runtime.auth.actor = async () => null;
	expect((await f.get()).status).toBe(401);
	expect(f.records.threads).toHaveLength(0);
});

test('consumer preview walks composition and dependency edges once across cycles', async () => {
	const f = await fixture();
	const { units } = await f.projection.registry(actor, project.id, commit);
	const root = units[0];
	const parent = {
		...root,
		id: 'page.parent',
		dependencies: [{ ...root.dependencies[0], unit: root.id }]
	};
	const top = { ...root, id: 'page.top', composition: { ...root.composition!, uses: [parent.id] } };
	expect(
		PrototypesFactory.consumers(root.id, [
			root,
			parent,
			top,
			{ ...parent, id: root.id, dependencies: [{ ...root.dependencies[0], unit: top.id }] }
		])
	).toEqual([parent.id, top.id]);
});

test('commenter can respond but cannot start a change even with a current approval', async () => {
	const f = await fixture();
	f.records.members.push({
		projectId: project.id,
		actorId: outsider.id,
		name: outsider.name,
		email: outsider.email,
		role: 'commenter'
	});
	f.runtime.auth.actor = async () => outsider;
	const target = await f.start();
	expect((await f.post({ ...apply, ...target })).status).toBe(403);
	expect(f.execute).not.toHaveBeenCalled();
});

test('threads on another branch at the same commit stay outside the preview', async () => {
	const f = await fixture();
	const before = await f.preview();
	const { threadId } = await f.start();
	f.records.threads[0].anchor.branch = 'other';
	expect(await f.preview()).toBe(before);
	expect((await f.post({ ...comment, threadId, preview: before })).status).toBe(409);
	expect(f.records.threads[0].comments).toHaveLength(1);
});

test('App submits only to the selected part and does not retry an uncertain write', async () => {
	const send = vi
		.fn()
		.mockResolvedValueOnce(new Response())
		.mockRejectedValueOnce(Error('offline'));
	const app = new PrototypesFactory(send);
	await app.preview(unit.id, scope);
	expect(send.mock.calls[0][0]).toBe(
		'/api/prototypes/' + unit.id + '?' + new URLSearchParams(scope)
	);
	const change = {
		...scope,
		action: 'comment' as const,
		text: 'More room',
		requestId: crypto.randomUUID(),
		preview: 'a'.repeat(64)
	};
	await expect(app.submit(unit.id, change)).rejects.toThrow('offline');
	expect(send).toHaveBeenCalledTimes(2);
	expect(send.mock.calls[1]).toEqual([
		'/api/prototypes/' + unit.id,
		expect.objectContaining({
			method: 'POST',
			redirect: 'error',
			credentials: 'same-origin',
			body: expect.any(String)
		})
	]);
	expect(JSON.parse(send.mock.calls[1][1].body)).toEqual(change);
});

test('published region survives replies and approval without allowing a different image', async () => {
	const f = await fixture();
	const target = {
		imageSha256: f.hash,
		state: 'default',
		viewport: 'desktop',
		region: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 }
	};
	const post = async (data: object) => f.post({ ...comment, preview: await f.preview(), ...data });
	expect((await post({ target: { ...target, viewport: 'mobile' } })).status).toBe(409);
	expect((await post({ target: { ...target, region: { ...target.region, x: 0.9 } } })).status).toBe(
		400
	);
	expect(f.records.threads).toHaveLength(0);
	expect((await post({ target })).status).toBe(201);
	const threadId = f.records.threads[0].id;
	expect(
		(await post({ threadId, target: { ...target, region: { ...target.region, x: 0 } } })).status
	).toBe(409);
	expect((await post({ threadId, text: 'Same spot' })).status).toBe(201);
	expect(f.records.threads[0].anchor).toMatchObject(target);
	expect(await (await f.get()).json()).toMatchObject({ threads: [{ id: threadId, target }] });
	expect((await f.post({ ...apply, threadId, preview: await f.preview() })).status).toBe(202);
	expect(JSON.parse(f.execute.mock.calls[0][0].payload.input.text)).toMatchObject({ target });
});
