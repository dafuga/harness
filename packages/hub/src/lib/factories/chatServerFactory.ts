import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { homeChatInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { handleHome } from './HomeServerFactory';
import { serveHubHome } from '../../routes/api/hub-home/homePolicy';
import type { HomeDeps } from '../../routes/api/hub-home/homePolicy.types';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import type { HubApiFactoryHandler } from './hubApiFactoryDispatch.types';
import type { ChatHistory, ChatScope } from './chatFactory.types';
import { orderedHistory } from './chatFactory';

const identifier = z
	.string()
	.min(1)
	.max(200)
	.refine((value) => value === value.trim());
const address = z.strictObject({
	accountId: identifier,
	instanceId: identifier,
	target: z.enum(['agent', 'task']),
	agentId: identifier,
	itemId: identifier
});
const intent = z.strictObject({ scope: address, id: z.uuid(), text: z.string().max(2000) });
const statuses = ['sent', 'queued', 'refused', 'unconfirmed'] as const;
const confirmMessage = confirmReceipt({ outcomes: statuses });
const outcome = z.strictObject({
	id: z.uuid(),
	status: z.enum(statuses)
});

export const ChatServerFactory = {
	read(authorized: ChatScope, history: ChatHistory) {
		return address.safeParse(authorized).success ? orderedHistory(authorized, history) : null;
	},

	prepare(actor: string, input: unknown) {
		const parsed = intent.safeParse(input);
		if (!parsed.success || parsed.data.scope.accountId !== actor) return null;
		const { scope, id, text } = parsed.data;
		const { agentId, itemId, instanceId } = scope;
		const chief = agentId === 'cos';
		if (chief && (scope.target !== 'agent' || instanceId !== 'cos')) return null;
		const message = homeChatInput.safeParse({
			id,
			agentId,
			itemId,
			kind: 'message',
			question: null,
			text,
			...(!chief && { runId: instanceId })
		});
		return message.success ? { scope, message: message.data } : null;
	}
};

// Home receipts only contain an id. Bind that id to the entire validated intent,
// including the conversation, so a reused client UUID cannot confirm another send.
async function queueId(save: NonNullable<ReturnType<typeof ChatServerFactory.prepare>>) {
	const bytes = new TextEncoder().encode(JSON.stringify(save));
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	const hex = Array.from(digest.slice(0, 16), (value) => value.toString(16).padStart(2, '0')).join(
		''
	);
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		'8' + hex.slice(13, 16),
		'a' + hex.slice(17, 20),
		hex.slice(20)
	].join('-');
}

/** The owner's browser only. Every refusal looks like an unknown route. */
const ownerBrowser = checkAccess({ who: 'owner', allow: [{ kind: 'browser' }] });
const { json, refuse } = respond({
	refusals: {
		denied: [404, 'not-found'],
		invalid: [400, 'invalid-input'],
		unconfirmed: [502, 'unconfirmed']
	}
});

function validPost(request: Request) {
	const url = new URL(request.url);
	return request.method === 'POST' && url.pathname === '/api/hub-home/chat' && !url.search;
}

/** Retain the established Home policy for owner sessions, current run validation and queue writes. */
export async function scopedChat(request: Request, deps: HomeDeps) {
	try {
		if (!validPost(request)) return refuse('denied');
		const session = await deps.sessions?.resolve(request);
		const access = ownerBrowser(session, deps.ownerId);
		if (!access.allowed) return refuse('denied');
		const input: unknown = JSON.parse(await readOverviewText(request, 16384));
		const save = ChatServerFactory.prepare(access.actorId, input);
		if (!save) return refuse('invalid');
		return await dispatch(request, deps, save);
	} catch (error) {
		if (error instanceof SyntaxError) return refuse('invalid');
		return hubHttpFailure(error);
	}
}

async function dispatch(
	request: Request,
	deps: HomeDeps,
	save: NonNullable<ReturnType<typeof ChatServerFactory.prepare>>
) {
	const url = new URL(request.url);
	const id = await queueId(save);
	const forwarded = new Headers(request.headers);
	forwarded.delete('content-length');
	const poll = request.headers.get('x-hub-chat') === 'receipt';
	if (poll) url.searchParams.set('id', id);
	const response = await serveHubHome(
		new Request(
			url,
			poll
				? { headers: forwarded }
				: {
						method: 'POST',
						headers: forwarded,
						body: JSON.stringify({ ...save.message, id })
					}
		),
		deps
	);
	if (!response.ok) return response;
	const receipt = confirmMessage(await response.json().catch(() => null), {
		parse: (value) => outcome.safeParse(value).data,
		match: (reply) => (reply.id === id ? reply.status : undefined)
	});
	if (!receipt.confirmed) return refuse('unconfirmed');
	return json({ status: receipt.outcome, id: save.message.id, scope: save.scope }, response.status);
}

export const serveChat: HubApiFactoryHandler = async (event) => {
	if (new URL(event.request.url).pathname !== '/api/hub-home/chat') return refuse('denied');
	if (!event.request.headers.has('x-hub-chat')) return handleHome(event);
	if (!['scoped', 'receipt'].includes(event.request.headers.get('x-hub-chat') ?? ''))
		return refuse('denied');
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	return scopedChat(event.request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		db: config.DB,
		bucket: config.CACHE,
		accounts: config.ACCOUNT_SYNC ?? null,
		now: Date.now()
	});
};
