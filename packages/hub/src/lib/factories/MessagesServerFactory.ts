import { z } from 'zod';
import { forwardOutgoingDraft } from '../../routes/(projects-sessions)/api/outgoing-drafts/outgoingGateway';
import type { OutgoingDraftDeps } from '../../routes/(projects-sessions)/api/outgoing-drafts/serveOutgoingDrafts.types';

const version = { id: z.uuid(), revision: z.int().positive() };
const fields = z.strictObject({
	to: z.array(z.string()).min(1),
	cc: z.array(z.string()),
	subject: z.string().optional(),
	body: z.string().min(1)
});
const change = z.discriminatedUnion('action', [
	z.strictObject({ ...version, action: z.literal('send') }),
	z.strictObject({ ...version, action: z.literal('discard') }),
	z.strictObject({ ...version, action: z.literal('edit'), message: fields })
]);
const record = z
	.object({
		...version,
		status: z.enum(['draft', 'sent', 'discarded']),
		delivery: z.enum(['idle', 'sending', 'failed', 'unconfirmed']),
		receipt: z
			.object({ reference: z.string().trim().min(1), url: z.string().optional() })
			.nullish(),
		canSend: z.boolean().optional(),
		message: fields.strip().extend({
			channel: z.enum(['gmail', 'slack', 'imessage', 'sms', 'telegram', 'github-comment', 'post']),
			account: z.string(),
			thread: z.object({ label: z.string(), url: z.string().optional() }).optional()
		})
	})
	.refine((row) =>
		row.status === 'sent' ? row.delivery === 'idle' && !!row.receipt : !row.receipt
	);

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });
const unavailable = () => reply({ error: 'drafts-unavailable' }, 503);
const uncertain = () => reply({ error: 'unconfirmed' }, 503);

function parseChange(body: string) {
	try {
		return change.safeParse(JSON.parse(body)).data;
	} catch {
		return undefined;
	}
}

function report(action: z.infer<typeof change>, value: unknown) {
	const row = record.safeParse(value).data;
	const failure = action.action === 'send' ? uncertain : unavailable;
	if (!row || row.id !== action.id) return failure();
	if (action.action === 'send') return reportSend(action.revision, row);
	const expected = action.action === 'edit' ? 'draft' : 'discarded';
	const revision = action.action === 'edit' ? action.revision + 1 : action.revision;
	if (row.status !== expected || row.revision !== revision || row.delivery !== 'idle')
		return unavailable();
	return reply(row);
}

function reportSend(revision: number, row: z.infer<typeof record>) {
	const same = row.revision === revision;
	const next = row.revision === revision + 1;
	if (same && row.status === 'sent') return reply(row);
	if (row.status === 'draft' && next && row.delivery === 'failed') return reply(row);
	if (row.status === 'draft' && same && row.delivery === 'unconfirmed')
		return reply({ ...row, canSend: false });
	return uncertain();
}

/** Tracker atomically reserves (id, revision) across requests. Never retry a lost response. */
export class MessagesServerFactory {
	constructor(private readonly deps: OutgoingDraftDeps) {}

	async serve(request: Request, read: (request: Request) => Promise<string | Response>) {
		if (!(await this.authorized(request))) return reply({ error: 'forbidden' }, 403);
		if (!this.deps.gateway) return unavailable();
		const { method } = request;
		if (method === 'GET') return this.forward('');
		if (method !== 'POST') return reply({ error: 'method-not-allowed' }, 405);
		const body = await read(request);
		if (body instanceof Response) return body;
		const action = parseChange(body);
		if (!action) return reply({ error: 'invalid draft action' }, 400);
		return this.forward(body, action);
	}

	private async authorized(request: Request) {
		const { ownerId, sessions } = this.deps;
		const session = await sessions?.resolve(request);
		return !!ownerId && session?.actor.id === ownerId && session.resource === 'projects';
	}

	private async forward(body: string, action?: z.infer<typeof change>) {
		const { gateway } = this.deps;
		if (!gateway) return unavailable();
		const failure = action?.action === 'send' ? uncertain : unavailable;
		try {
			const method = action ? 'POST' : 'GET';
			const response = await forwardOutgoingDraft(method, body, gateway, this.deps);
			if (response.status !== 200) return await rejected(response, failure);
			const data: unknown = await response.json();
			return action ? report(action, data) : reply(z.array(record).parse(data));
		} catch {
			return failure();
		}
	}
}

async function rejected(response: Response, failure: () => Response) {
	await response.body?.cancel();
	if ([400, 403, 404, 409, 413].includes(response.status))
		return reply({ error: 'draft action rejected' }, response.status);
	return failure();
}
