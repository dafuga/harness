import { expect, test } from 'vitest';
import { project, outsider } from '../support/projectionFixture';
import {
	apply,
	comment,
	scope,
	prototypeFixture as fixture
} from '../support/prototypeServerFixture';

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

test('a person outside the project reads nothing, writes nothing and wakes no agent', async () => {
	const f = await fixture();
	const target = await f.start();
	const threads = structuredClone(f.records.threads);
	f.runtime.auth.actor = async () => outsider;
	const answers = [
		await f.get(),
		await f.post({ ...comment, preview: target.preview }),
		await f.post({ ...apply, ...target })
	];
	for (const answer of answers) {
		expect(answer.status).toBe(403);
		expect(await answer.json()).toEqual({ error: 'forbidden' });
	}
	expect(f.records.threads).toEqual(threads);
	expect(f.execute).not.toHaveBeenCalled();
});
