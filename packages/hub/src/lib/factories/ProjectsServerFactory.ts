import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { Actor, CollaborationApi } from 'collaboration';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { hubBody, hubHttp } from '../../utils/networking-security/hub-http/hubHttp';

export async function listProjects(runtime: HubApiRuntime, actor: Actor): Promise<Response> {
	let connection: ReturnType<HubApiRuntime['connect']>;
	try {
		connection = runtime.connect();
	} catch (error) {
		if (
			actor.id === runtime.projectOwnerId &&
			error &&
			typeof error === 'object' &&
			'code' in error &&
			error.code === 'collaboration-disabled'
		)
			return hubHttp([]);
		throw error;
	}
	return hubHttp(await connection.api.listProjects(actor));
}
export async function collection(c: Pick<Context, 'api' | 'request' | 'actor'>) {
	if (c.request.method !== 'POST') return hubHttp({ error: 'method-denied' }, 405);
	const body = await hubBody(c.request);
	if (
		typeof body.name !== 'string' ||
		!body.name.trim() ||
		typeof body.repositoryId !== 'number' ||
		!Number.isSafeInteger(body.repositoryId) ||
		body.repositoryId < 1
	)
		return hubFail('invalid-input');
	return hubHttp(
		await c.api.createProject(c.actor, {
			name: body.name,
			repositoryId: body.repositoryId
		}),
		201
	);
}

export async function readProject(c: Context, operation: string) {
	if (c.request.method !== 'GET') return hubHttp({ error: 'method-denied' }, 405);
	if (operation && operation !== 'members') return hubHttp({ error: 'not-found' }, 404);
	const { api, actor, projectId } = c;
	if (operation === 'members') return hubHttp(await api.listMembers(actor, projectId));
	const project = await api.getProject(actor, projectId);
	return hubHttp({ ...project, executionAvailable: await executable(c, project) });
}
export async function manageMembers(
	c: Context,
	input: { parts: string[]; body: Record<string, unknown> }
) {
	const { api, actor, projectId, request } = c,
		{ parts, body } = input;
	if (body.projectId !== undefined && body.projectId !== projectId) return hubFail('invalid-input');
	if (parts.length === 2 && request.method === 'DELETE' && parts[0] === 'members' && parts[1]) {
		const memberId = parts[1].trim();
		if (!memberId) return hubFail('invalid-input');
		await api.removeMember(actor, { projectId, memberId });
		return hubHttp({ ok: true });
	}
	if (request.method === 'POST' && parts[0] === 'invitations') return invitation(c, input);
	return hubHttp({ error: 'method-denied' }, 405);
}

async function acceptInvitation(
	c: Context,
	input: { parts: string[]; body: Record<string, unknown> }
) {
	const invitationId = input.parts[1]?.trim();
	if (!invitationId || typeof input.body.code !== 'string') return hubFail('invalid-input');
	return hubHttp(
		await c.api.acceptInvitation(c.actor, {
			projectId: c.projectId,
			invitationId,
			code: input.body.code
		})
	);
}

async function invitation(c: Context, input: { parts: string[]; body: Record<string, unknown> }) {
	const { api, actor, projectId } = c,
		{ parts, body } = input;
	if (parts[2] === 'accept' && parts.length === 3) return acceptInvitation(c, input);
	if (
		typeof body.email !== 'string' ||
		parts.length !== 1 ||
		(body.role !== 'viewer' && body.role !== 'commenter' && body.role !== 'writer')
	)
		return hubFail('invalid-input');
	return hubHttp(
		await api.createInvitation(actor, {
			projectId,
			email: body.email,
			role: body.role
		}),
		201
	);
}

export async function executable(
	context: Context,
	project: Awaited<ReturnType<CollaborationApi['getProject']>>
) {
	return (
		['owner', 'writer'].includes(project.role) &&
		Boolean(await context.executor?.available(project))
	);
}
