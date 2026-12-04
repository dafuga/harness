import { measureWorkload } from '../../../../test/support/measureWorkload';
import { expect, test } from 'vitest';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { hubRuntime } from '../../src/routes/api/[...path]/hubRuntime';
import {
	actor,
	outsider,
	project,
	unit,
	commit,
	projectionFixture
} from '../support/projectionFixture';
const base = 'https://fixture.example/api/projects/';
function post(path: string, body: unknown = {}) {
	return new Request(base + project.id + '/' + path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}
test('hosted routes refuse execution even for the owner and return safe auth errors', () =>
	measureWorkload('hub.controller.hub-api', 'authenticated-project-routing', async () => {
		const f = projectionFixture();
		for (const operation of ['runs', 'plans', 'approve', 'changes'])
			expect((await f.controller.handle(post(operation))).status).toBe(403);
		f.setActor(null);
		expect((await f.controller.handle(new Request(base))).status).toBe(401);
		f.setActor(outsider);
		expect((await f.controller.handle(new Request(base + project.id))).status).toBe(403);
		const runtime = hubRuntime({
			HARNESS_ENVIRONMENT: 'local',
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id
		});
		let signedIn = actor;
		const unconfigured = new HubApiController({
			...runtime,
			auth: { handle: async () => null, actor: async () => signedIn }
		});
		const collection = await unconfigured.handle(new Request(base));
		expect(collection.status).toBe(200);
		expect(await collection.json()).toEqual([]);
		expect((await unconfigured.handle(new Request(base, { method: 'POST' }))).status).toBe(503);
		signedIn = outsider;
		expect((await unconfigured.handle(new Request(base))).status).toBe(503);
	}));
test('comments use verified server identity, actual GitHub acknowledgment and exact project', async () => {
	const f = projectionFixture(),
		anchor = {
			branch: 'feat/a/b',
			commit,
			entityId: unit.id,
			version: null,
			imageSha256: null,
			state: null,
			viewport: null,
			region: null
		};
	const body = {
		requestId: '8775318f-d765-4e78-9d40-6cb92e1f6b11',
		anchor,
		text: 'Please simplify this.'
	};
	const reply = await f.controller.handle(post('comments', body));
	expect(reply.status).toBe(201);
	const thread = (await reply.json()) as {
		collaborationCommit: string;
		comments: { actor: typeof actor }[];
	};
	expect(thread.collaborationCommit).toBe('f'.repeat(40));
	expect(thread.comments[0].actor.id).toBe(actor.id);
	expect(
		(await f.controller.handle(post('comments', { ...body, projectId: 'different-project' })))
			.status
	).toBe(400);
});
test('a forged actor or role is not accepted from request JSON', async () => {
	const f = projectionFixture();
	f.setActor(outsider);
	const reply = await f.controller.handle(
		post('invitations', {
			email: 'friend@gmail.com',
			role: 'commenter',
			actor,
			ownerId: outsider.id
		})
	);
	expect(reply.status).toBe(403);
	expect(await reply.json()).toEqual({ error: 'forbidden' });
});

test('only an owner can read active invitations with the membership roster', () =>
	measureWorkload(
		'collaboration.function.create-collaboration',
		'project-membership-read',
		async () => {
			let now = new Date('2026-12-01T09:00:00Z');
			const f = projectionFixture(() => now);
			const invite = (email: string, projectId = project.id) =>
				f.api.createInvitation(actor, { projectId, email, role: 'viewer' });
			const expired = await invite('expired@example.invalid');
			now = new Date(expired.expiresAt);
			const accepted = await invite(outsider.email);
			await f.api.acceptInvitation(outsider, {
				projectId: project.id,
				invitationId: accepted.id,
				code: accepted.code
			});
			const second = await f.api.createProject(actor, {
				name: 'Another project',
				repositoryId: project.sourceRepository.id
			});
			await invite('other-project@example.invalid', second.id);
			const pending = await invite('pending@example.invalid');
			const path = base + project.id + '/members';
			const request = new Request(path + '?include=pending-invitations');
			const reply = await f.controller.handle(request);
			expect(reply.status).toBe(200);
			expect(reply.headers.get('Cache-Control')).toBe('no-store');
			const legacy = await f.controller.handle(new Request(path));
			const members = await legacy.json();
			expect(members).toEqual([
				expect.objectContaining({ actorId: actor.id, role: 'owner' }),
				expect.objectContaining({ actorId: outsider.id, role: 'viewer' })
			]);
			expect(await reply.json()).toEqual({
				members,
				pendingInvitations: [
					{
						id: pending.id,
						email: 'pending@example.invalid',
						role: 'viewer',
						expiresAt: pending.expiresAt
					}
				]
			});
			f.setActor(outsider);
			const denied = await f.controller.handle(request);
			expect(denied.status).toBe(403);
			expect(await denied.json()).toEqual({ error: 'forbidden' });
			f.setActor(null);
			expect((await f.controller.handle(request)).status).toBe(401);
		}
	));
