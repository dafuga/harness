import { z } from 'zod';
import {
	IMPORTS_PATH,
	buildImportReview,
	importList,
	postImportComment,
	readImportJson,
	revision,
	slug,
	verifyImportDetail,
	verifyImportHistory,
	verifyImportRevisionDetail
} from './prototypeImports';
import type { importComment } from './prototypeImports';
import { createImportSessionSender, type ImportSessionOptions } from './prototypeSessionComment';
import type {
	PrototypeImportHistory,
	PrototypeImportSummary,
	PrototypeRequest,
	PrototypeRevisionRequest,
	Review
} from './prototypeReview.types';

export type { ImportSessionOptions };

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

const getInit: RequestInit = {
	cache: 'no-store',
	redirect: 'error',
	credentials: 'same-origin'
};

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
		return this.send(
			'/api/prototypes/' + PrototypesFactory.part.parse(plan) + '?' + query,
			getInit
		);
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
			: await readImportJson(await this.send(IMPORTS_PATH, getInit));
		return importList.parse(raw).projects;
	}

	async listImportRevisions(
		project: string,
		native?: PrototypeRevisionRequest
	): Promise<PrototypeImportHistory> {
		const target = slug.parse(project);
		const url = IMPORTS_PATH + '?project=' + encodeURIComponent(target) + '&history=1';
		const raw = native
			? await native({ method: 'GET', project: target, history: true })
			: await readImportJson(await this.send(url, getInit));
		return verifyImportHistory(raw, target);
	}

	async readImport(
		project: string,
		native?: PrototypeRequest,
		options?: ImportSessionOptions
	): Promise<Review> {
		const target = slug.parse(project);
		const url = IMPORTS_PATH + '?project=' + encodeURIComponent(target);
		const raw = native
			? await native({ method: 'GET', project: target })
			: await readImportJson(await this.send(url, getInit));
		const detail = await verifyImportDetail(raw, target);
		const sendToSession = this.sessionSender(detail.project, detail.revision, native, options);
		const comment = this.importCommenter(detail.project, detail.revision, native);
		const latestRevision = detail.revision;
		return buildImportReview({ detail, writable: true, latestRevision, sendToSession, comment });
	}

	async readImportRevision(
		project: string,
		rev: string,
		native?: PrototypeRevisionRequest,
		options?: ImportSessionOptions
	): Promise<Review> {
		const target = slug.parse(project);
		const expected = revision.parse(rev);
		const url = IMPORTS_PATH + '?' + new URLSearchParams({ project: target, revision: expected });
		const raw = native
			? await native({ method: 'GET', project: target, revision: expected })
			: await readImportJson(await this.send(url, getInit));
		const detail = await verifyImportRevisionDetail(raw, target, expected);
		const sendToSession = this.sessionSender(detail.project, detail.revision, native, options);
		const comment = this.importCommenter(detail.project, detail.revision, native);
		const { latest: writable, latestRevision } = detail;
		return buildImportReview({ detail, writable, latestRevision, sendToSession, comment });
	}

	private sessionSender(
		project: string,
		rev: string,
		native?: PrototypeRequest,
		options?: ImportSessionOptions
	) {
		return createImportSessionSender({
			project,
			revision: rev,
			fallbackFetch: this.send,
			native,
			options
		});
	}

	private importCommenter(
		project: string,
		rev: string,
		native?: PrototypeRequest
	): Review['comment'] {
		return async (text, requestId, threadId) => {
			await this.commentImport({ project, revision: rev, text, requestId, threadId }, native);
			return 'shared';
		};
	}

	async commentImport(
		input: z.input<typeof importComment>,
		native?: PrototypeRequest
	): Promise<{ ok: true }> {
		return postImportComment(this.send, input, native);
	}
}
