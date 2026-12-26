import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { sendCommand } from '@dafuga01/factory-runtime/modules/sendCommand';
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

const access = checkAccess({ who: 'owner', allow: [{ resource: 'projects' }] });
const command = sendCommand({ rejected: [400, 403, 404, 409, 413] });
const confirm = confirmReceipt({ outcomes: ['sent', 'failed', 'unconfirmed', 'applied'] });
const replies = respond({
	refusals: {
		forbidden: [403, 'forbidden'],
		method: [405, 'method-not-allowed'],
		invalid: [400, 'invalid draft action'],
		unavailable: [503, 'drafts-unavailable'],
		unconfirmed: [503, 'unconfirmed']
	}
});

type Change = z.infer<typeof change>;
type Draft = z.infer<typeof record>;

function parseChange(body: string) {
	try {
		return change.safeParse(JSON.parse(body)).data;
	} catch {
		return undefined;
	}
}

function sendOutcome(revision: number, row: Draft) {
	const same = row.revision === revision;
	const next = row.revision === revision + 1;
	if (same && row.status === 'sent') return 'sent';
	if (row.status === 'draft' && next && row.delivery === 'failed') return 'failed';
	if (row.status === 'draft' && same && row.delivery === 'unconfirmed') return 'unconfirmed';
}

function sameRecipients(requested: string[], returned: string[]) {
	return (
		requested.length === returned.length &&
		requested.every((entry, i) => entry.trim() === returned[i])
	);
}

function matchesEdit(requested: z.infer<typeof fields>, returned: Draft['message']) {
	return (
		requested.body === returned.body &&
		requested.subject?.trim() === returned.subject &&
		sameRecipients(requested.to, returned.to) &&
		sameRecipients(requested.cc, returned.cc)
	);
}

function changeOutcome(action: Change, row: Draft) {
	if (action.action === 'edit' && !matchesEdit(action.message, row.message)) return;
	const expected = action.action === 'edit' ? 'draft' : 'discarded';
	const revision = action.action === 'edit' ? action.revision + 1 : action.revision;
	if (row.status === expected && row.revision === revision && row.delivery === 'idle')
		return 'applied';
}

function report(action: Change, value: unknown) {
	const result = confirm(value, {
		parse: (data) => record.safeParse(data).data,
		match: (row) => {
			if (row.id !== action.id) return undefined;
			return action.action === 'send'
				? sendOutcome(action.revision, row)
				: changeOutcome(action, row);
		}
	});
	if (!result.confirmed)
		return replies.refuse(action.action === 'send' ? 'unconfirmed' : 'unavailable');
	const { outcome, receipt } = result;
	return replies.json(outcome === 'unconfirmed' ? { ...receipt, canSend: false } : receipt);
}

/** Tracker atomically reserves (id, revision) across requests. Never retry a lost response. */
export class MessagesServerFactory {
	constructor(private readonly deps: OutgoingDraftDeps) {}

	async serve(request: Request, read: (request: Request) => Promise<string | Response>) {
		const session = await this.deps.sessions?.resolve(request);
		if (!access(session, this.deps.ownerId).allowed) return replies.refuse('forbidden');
		if (!this.deps.gateway) return replies.refuse('unavailable');
		const { method } = request;
		if (method === 'GET') return this.forward('');
		if (method !== 'POST') return replies.refuse('method');
		const body = await read(request);
		if (body instanceof Response) return body;
		const action = parseChange(body);
		if (!action) return replies.refuse('invalid');
		return this.forward(body, action);
	}

	private async forward(body: string, action?: Change) {
		const { gateway } = this.deps;
		if (!gateway) return replies.refuse('unavailable');
		const failure = action?.action === 'send' ? 'unconfirmed' : 'unavailable';
		const method = action ? 'POST' : 'GET';
		const sent = await command(() => forwardOutgoingDraft(method, body, gateway, this.deps));
		if (sent.kind === 'rejected')
			return replies.json({ error: 'draft action rejected' }, sent.status);
		if (sent.kind === 'lost') return replies.refuse(failure);
		if (action) return report(action, sent.data);
		const drafts = z.array(record).safeParse(sent.data);
		return drafts.success ? replies.json(drafts.data) : replies.refuse(failure);
	}
}
