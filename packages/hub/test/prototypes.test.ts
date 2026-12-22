import { expect, test } from 'vitest';
import { PrototypesFactory } from '../src/lib/factories/PrototypesFactory';
import { actor, commit, project, unit } from './support/projectionFixture';
import {
	apply,
	comment,
	scope,
	prototypeFixture as fixture
} from './support/prototypeServerFixture';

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

test('threads on another branch at the same commit stay outside the preview', async () => {
	const f = await fixture();
	const before = await f.preview();
	const { threadId } = await f.start();
	f.records.threads[0].anchor.branch = 'other';
	expect(await f.preview()).toBe(before);
	expect((await f.post({ ...comment, threadId, preview: before })).status).toBe(409);
	expect(f.records.threads[0].comments).toHaveLength(1);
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
