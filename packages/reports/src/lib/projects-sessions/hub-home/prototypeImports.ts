import { z } from 'zod';
import type { PrototypeImportHistory, PrototypeRequest, Review } from './prototypeReview.types';

export const MAX_IMPORT_BYTES = 5 * 1_048_576;
export const IMPORTS_PATH = '/api/prototypes/imports';
export const slug = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
export const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const importSummary = z.object({
	project: slug,
	name: z.string().trim().min(1).max(120),
	revision
});
export const importList = z.object({ projects: z.array(importSummary) });
export const importMessage = z.object({
	id: z.string().min(1),
	threadId: z.string().min(1),
	revision,
	text: z.string(),
	at: z.string().refine((value) => !Number.isNaN(Date.parse(value)))
});
export const importDetail = importSummary.extend({
	html: z.string().min(1),
	messages: z.array(importMessage)
});
export const importRevisionDetail = importDetail.extend({
	latestRevision: revision,
	latest: z.boolean()
});
const importRevisionEntry = z.object({
	revision,
	name: z.string().trim().min(1).max(120),
	importedAt: z
		.string()
		.refine((value) => !Number.isNaN(Date.parse(value)))
		.nullable(),
	bytes: z.number().int().nonnegative().optional(),
	latest: z.boolean(),
	commentCount: z.number().int().nonnegative()
});
export const importHistory = z.object({
	project: slug,
	name: z.string().trim().min(1).max(120),
	latestRevision: revision,
	revisions: z.array(importRevisionEntry)
});
export const importComment = z.object({
	project: slug,
	revision,
	text: z.string().trim().min(1).max(12000),
	requestId: z.uuid(),
	threadId: z.string().trim().min(1).max(120).optional()
});
export const importOk = z.object({ ok: z.literal(true) });

export async function readImportJson(response: Response): Promise<unknown> {
	if (!response.ok) throw new Error('Prototype request failed');
	return response.json();
}

async function verifyHtmlDigest(html: string, expectedRevision: string) {
	const bytes = new TextEncoder().encode(html);
	if (bytes.byteLength > MAX_IMPORT_BYTES) throw new Error('Prototype exceeds size limit');
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
	if (hex !== expectedRevision) throw new Error('Prototype revision mismatch');
}

export async function verifyImportDetail(raw: unknown, project: string) {
	const detail = importDetail.parse(raw);
	if (detail.project !== project) throw new Error('Prototype project mismatch');
	await verifyHtmlDigest(detail.html, detail.revision);
	return detail;
}

export async function verifyImportRevisionDetail(
	raw: unknown,
	project: string,
	expectedRevision: string
) {
	const detail = importRevisionDetail.parse(raw);
	if (detail.project !== project) throw new Error('Prototype project mismatch');
	if (detail.revision !== expectedRevision) throw new Error('Prototype revision mismatch');
	if (detail.messages.some((message) => message.revision !== detail.revision)) {
		throw new Error('Prototype comment revision mismatch');
	}
	await verifyHtmlDigest(detail.html, detail.revision);
	return detail;
}

export async function postImportComment(
	send: typeof fetch,
	input: z.input<typeof importComment>,
	native?: PrototypeRequest
): Promise<{ ok: true }> {
	const parsed = importComment.parse(input);
	const body = JSON.stringify({
		action: 'comment',
		project: parsed.project,
		revision: parsed.revision,
		text: parsed.text,
		requestId: parsed.requestId,
		...(parsed.threadId ? { threadId: parsed.threadId } : {})
	});
	const raw = native
		? await native({ method: 'POST', project: parsed.project, body })
		: await readImportJson(
				await send(IMPORTS_PATH, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body,
					credentials: 'same-origin',
					redirect: 'error'
				})
			);
	return importOk.parse(raw);
}

export function verifyImportHistory(raw: unknown, project: string): PrototypeImportHistory {
	const history = importHistory.parse(raw);
	if (history.project !== project) throw new Error('Prototype project mismatch');
	return history;
}

export function buildImportReview(input: {
	detail: z.infer<typeof importDetail>;
	writable: boolean;
	latestRevision: string;
	comment?: Review['comment'];
	sendToSession?: Review['sendToSession'];
	native?: PrototypeRequest;
}): Review {
	const { detail, writable, latestRevision, comment, sendToSession } = input;
	return {
		images: [],
		html: detail.html,
		revision: detail.revision,
		latestRevision,
		latest: detail.revision === latestRevision,
		consumers: [],
		messages: detail.messages.map(({ id, threadId, revision: msgRev, text, at }) => ({
			id,
			threadId,
			revision: msgRev,
			text,
			at
		})),
		image: async () => {
			throw new Error('Prototype uses interactive HTML');
		},
		comment: writable ? comment : undefined,
		sendToSession: writable ? sendToSession : undefined
	};
}
