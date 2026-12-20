import { z } from 'zod';
import type { PrototypeImportSummary, PrototypeRequest, Review } from './prototypeReview.types';

const MAX_IMPORT_BYTES = 5 * 1_048_576;
const IMPORTS_PATH = '/api/prototypes/imports';
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const importSummary = z.object({
	project: slug,
	name: z.string().trim().min(1).max(120),
	revision
});
const importList = z.object({ projects: z.array(importSummary) });
const importMessage = z.object({
	id: z.string().min(1),
	threadId: z.string().min(1),
	revision,
	text: z.string(),
	at: z.string().refine((value) => !Number.isNaN(Date.parse(value)))
});
const importDetail = importSummary.extend({
	html: z.string().min(1),
	messages: z.array(importMessage)
});
const importComment = z.object({
	project: slug,
	revision,
	text: z.string().trim().min(1).max(12000),
	requestId: z.uuid(),
	threadId: z.string().trim().min(1).max(120).optional()
});
const importOk = z.object({ ok: z.literal(true) });

const scope = z.strictObject({
	projectId: z.uuid(),
	branch: z
		.string()
		.trim()
		.min(1)
		.max(255)
		.refine((b) => b !== 'harness-evidence'),
	commit: z.string().regex(/^[a-f0-9]{40}$/),
	version: z.string().regex(/^v\d{3,}$/)
});
const write = scope.extend({ requestId: z.uuid(), preview: z.string().regex(/^[a-f0-9]{64}$/) });
const fraction = z.number().min(0).max(1);
const target = z.strictObject({
	imageSha256: z.string().regex(/^[a-f0-9]{64}$/),
	state: z.string().trim().min(1).max(200),
	viewport: z.enum(['desktop', 'tablet', 'mobile', 'diagram']),
	region: z
		.strictObject({
			x: fraction,
			y: fraction,
			width: fraction.positive(),
			height: fraction.positive()
		})
		.refine((r) => r.x + r.width <= 1 && r.y + r.height <= 1)
});
const action = z.discriminatedUnion('action', [
	write.extend({
		action: z.literal('comment'),
		threadId: z.uuid().optional(),
		target: target.optional(),
		text: z.string().trim().min(1).max(12000)
	}),
	write.extend({
		action: z.literal('apply'),
		approved: z.literal(true),
		threadId: z.uuid(),
		provider: z.enum(['codex', 'claude']),
		model: z.string().trim().min(1).max(120)
	})
]);

async function readJson(response: Response): Promise<unknown> {
	if (!response.ok) throw new Error('Prototype request failed');
	return response.json();
}

async function verifyImportDetail(raw: unknown, project: string) {
	const detail = importDetail.parse(raw);
	if (detail.project !== project) throw new Error('Prototype project mismatch');
	const bytes = new TextEncoder().encode(detail.html);
	if (bytes.byteLength > MAX_IMPORT_BYTES) throw new Error('Prototype exceeds size limit');
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
	if (hex !== detail.revision) throw new Error('Prototype revision mismatch');
	return detail;
}

/** The selected reusable part is the plan's registered unit, never its display name. */
export class PrototypesFactory {
	static readonly target = target;
	static readonly scope = scope;
	static readonly action = action;
	static readonly slug = slug;
	static readonly revision = revision;
	static readonly part = z
		.string()
		.max(120)
		.regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/);

	constructor(private readonly send: typeof fetch = globalThis.fetch.bind(globalThis)) {}

	/** Never replay an uncertain write or follow a redirect with a comment. */
	preview(plan: string, selection: z.input<typeof scope>) {
		const query = new URLSearchParams(scope.parse(selection));
		return this.send('/api/prototypes/' + PrototypesFactory.part.parse(plan) + '?' + query, {
			cache: 'no-store',
			redirect: 'error',
			credentials: 'same-origin'
		});
	}

	submit(plan: string, change: z.input<typeof action>) {
		return this.send('/api/prototypes/' + PrototypesFactory.part.parse(plan), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(action.parse(change)),
			credentials: 'same-origin',
			redirect: 'error'
		});
	}

	async listImports(native?: PrototypeRequest): Promise<PrototypeImportSummary[]> {
		const raw = native
			? await native({ method: 'GET' })
			: await readJson(
					await this.send(IMPORTS_PATH, {
						cache: 'no-store',
						redirect: 'error',
						credentials: 'same-origin'
					})
				);
		return importList.parse(raw).projects;
	}

	async readImport(project: string, native?: PrototypeRequest): Promise<Review> {
		const target = slug.parse(project);
		const url = IMPORTS_PATH + '?project=' + encodeURIComponent(target);
		const raw = native
			? await native({ method: 'GET', project: target })
			: await readJson(
					await this.send(url, {
						cache: 'no-store',
						redirect: 'error',
						credentials: 'same-origin'
					})
				);
		const detail = await verifyImportDetail(raw, target);
		return {
			images: [],
			html: detail.html,
			consumers: [],
			messages: detail.messages.map(({ id, threadId, text, at }) => ({ id, threadId, text, at })),
			image: async () => {
				throw new Error('Prototype uses interactive HTML');
			},
			comment: async (text, requestId, threadId) => {
				await this.commentImport(
					{ project: target, revision: detail.revision, text, requestId, threadId },
					native
				);
				return 'shared';
			}
		};
	}

	async commentImport(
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
			: await readJson(
					await this.send(IMPORTS_PATH, {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body,
						credentials: 'same-origin',
						redirect: 'error'
					})
				);
		return importOk.parse(raw);
	}
}
