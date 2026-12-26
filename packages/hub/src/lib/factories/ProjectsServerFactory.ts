import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { Actor, CollaborationApi } from 'collaboration';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { hubBody } from '../../utils/networking-security/hub-http/hubHttp';

// The front door resolved the session; either kind may act, so the kind is not read here.
const access = checkAccess({ who: 'signed-in', allow: [{ kind: 'browser' }, { kind: 'native' }] });
const receipt = confirmReceipt({ outcomes: ['matched'] });
const { json } = respond({ refusals: {} });

function reply(body: unknown, status = 200): Response {
	const response = json(body, status);
	response.headers.set('Referrer-Policy', 'no-referrer');
	return response;
}

const signedIn = (actor: Actor): boolean => access({ actor, kind: 'browser' }).allowed;
const sessionRequired = () => reply({ error: 'session-required' }, 401);

const unavailable = () => reply({ error: 'unavailable' }, 503);

function matches<T>(value: T, expected: (row: T) => boolean) {
	return receipt(value, {
		parse: () => value,
		match: (row) => (expected(row) ? 'matched' : undefined)
	}).confirmed;
}

export async function listProjects(runtime: HubApiRuntime, actor: Actor): Promise<Response> {
	if (!signedIn(actor)) return sessionRequired();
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
			return reply([]);
		throw error;
	}
	return reply(await connection.api.listProjects(actor));
}
export async function collection(c: Pick<Context, 'api' | 'request' | 'actor'>) {
	if (!signedIn(c.actor)) return sessionRequired();
	if (c.request.method !== 'POST') return reply({ error: 'method-denied' }, 405);
	const body = await hubBody(c.request);
	if (
		typeof body.name !== 'string' ||
		!body.name.trim() ||
		typeof body.repositoryId !== 'number' ||
		!Number.isSafeInteger(body.repositoryId) ||
		body.repositoryId < 1
	)
		return hubFail('invalid-input');
	const { name, repositoryId } = body;
	const created = await c.api.createProject(c.actor, { name, repositoryId });
	const confirmed = matches(
		created,
		(row) =>
			Boolean(row.id.trim()) &&
			row.ownerId === c.actor.id &&
			row.role === 'owner' &&
			row.name === name.trim() &&
			row.sourceRepository.id === repositoryId
	);
	return confirmed ? reply(created, 201) : unavailable();
}

export async function readProject(c: Context, operation: string) {
	if (!signedIn(c.actor)) return sessionRequired();
	if (c.request.method !== 'GET') return reply({ error: 'method-denied' }, 405);
	if (operation && operation !== 'members') return reply({ error: 'not-found' }, 404);
	const { api, actor, projectId } = c;
	if (operation === 'members') {
		const members = await api.listMembers(actor, projectId);
		return matches(members, (rows) => rows.every((member) => member.projectId === projectId))
			? reply(members)
			: unavailable();
	}
	const project = await api.getProject(actor, projectId);
	if (!matches(project, (row) => row.id === projectId)) return unavailable();
	return reply({ ...project, executionAvailable: await executable(c, project) });
}
export async function manageMembers(
	c: Context,
	input: { parts: string[]; body: Record<string, unknown> }
) {
	const { actor, request, projectId } = c,
		{ parts, body } = input;
	if (!signedIn(actor)) return sessionRequired();
	if (body.projectId !== undefined && body.projectId !== projectId) return hubFail('invalid-input');
	if (parts.length === 2 && request.method === 'DELETE' && parts[0] === 'members' && parts[1])
		return removeMember(c, parts[1].trim());
	if (request.method === 'POST' && parts[0] === 'invitations') return invitation(c, input);
	return reply({ error: 'method-denied' }, 405);
}

async function removeMember({ api, actor, projectId }: Context, memberId: string) {
	if (!memberId) return hubFail('invalid-input');
	await api.removeMember(actor, { projectId, memberId });
	return reply({ ok: true });
}

async function acceptInvitation(
	c: Context,
	input: { parts: string[]; body: Record<string, unknown> }
) {
	const invitationId = input.parts[1]?.trim();
	if (!invitationId || typeof input.body.code !== 'string') return hubFail('invalid-input');
	const accepted = await c.api.acceptInvitation(c.actor, {
		projectId: c.projectId,
		invitationId,
		code: input.body.code
	});
	return matches(accepted, (row) => row.id === c.projectId) ? reply(accepted) : unavailable();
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
	const invitation = await api.createInvitation(actor, {
		projectId,
		email: body.email,
		role: body.role
	});
	return matches(invitation, (row) => row.projectId === projectId)
		? reply(invitation, 201)
		: unavailable();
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
