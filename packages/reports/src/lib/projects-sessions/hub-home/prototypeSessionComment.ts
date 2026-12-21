import { z } from 'zod';
import type { AppViewerFetcher, VerifiedCommentTarget } from './appViewerAdapter.types';
import { verifyCreateCommentReceipt } from './appViewerCommentsSchema';
import type { CompareCommentTarget, PrototypeRequest, Review } from './prototypeReview.types';

export type ImportSessionOptions = {
	sessionFetcher?: AppViewerFetcher | null;
	host?: string;
};

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV6_HOST_RE = /^\[[0-9a-f:]+\]$/i;
const COMPARE_VERSION_RE = /^[ebp]:.{1,78}$/;
const SESSION_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

export function normalizeSessionHost(raw?: string | null): string | undefined {
	const host = raw?.trim().toLowerCase();
	if (!host || host.length > 160) return undefined;
	if (IPV6_HOST_RE.test(host)) return host;
	return host.length <= 253 && host.split('.').every((label) => HOST_LABEL_RE.test(label))
		? host
		: undefined;
}

const sessionCommentInput = z.object({
	project: slug,
	revision,
	text: z.string().trim().min(1).max(4000),
	requestId: z.string().trim().regex(SESSION_KEY_RE),
	host: z.string().trim().min(1).max(160),
	compare: z.object({
		version: z.string().trim().regex(COMPARE_VERSION_RE),
		page: z.string().trim().min(1).max(120),
		part: z.string().trim().min(1).max(120).optional()
	})
});

function buildSessionTarget(parsed: z.infer<typeof sessionCommentInput>): VerifiedCommentTarget {
	const pageId = parsed.compare.page;
	const partId = parsed.compare.part ?? pageId;
	return {
		scope: {
			ok: true,
			projectId: parsed.project,
			revision: parsed.revision,
			versionId: parsed.revision,
			host: parsed.host,
			hosts: [parsed.host]
		},
		env: {
			id: parsed.project,
			name: parsed.project,
			version: parsed.revision,
			address: null,
			state: 'ready',
			canBeOpened: 'not-live'
		},
		key: parsed.requestId,
		text: parsed.text,
		pageId,
		partId
	};
}

function buildSessionBody(
	parsed: z.infer<typeof sessionCommentInput>,
	target: VerifiedCommentTarget
): string {
	return JSON.stringify({
		commentId: target.key,
		partId: target.partId,
		pageId: target.pageId,
		versionId: parsed.revision,
		body: target.text,
		expectedRevision: parsed.revision,
		host: parsed.host,
		idempotencyKey: target.key,
		sendToSession: true,
		compareVersion: parsed.compare.version
	});
}

/** Dispatches an explicit compare comment via CommentsServerFactory and verifies its receipt. */
export async function postImportSessionComment(
	send: AppViewerFetcher,
	input: {
		project: string;
		revision: string;
		text: string;
		requestId: string;
		host?: string;
		compare: CompareCommentTarget;
	}
): Promise<{ state: 'shared'; commentId: string }> {
	const host = normalizeSessionHost(input.host);
	if (!host) throw new Error('Session comment host is not configured.');
	const parsed = sessionCommentInput.parse({ ...input, host });
	const target = buildSessionTarget(parsed);
	const url = `/api/projects/${encodeURIComponent(parsed.project)}/comments`;
	const response = await send(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: buildSessionBody(parsed, target),
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!response.ok) throw new Error(`Comment request failed (${response.status}).`);
	verifyCreateCommentReceipt(await response.json(), target, parsed.compare.version);
	return { state: 'shared', commentId: parsed.requestId };
}

function resolveSessionFetcher(
	fallback: AppViewerFetcher,
	native?: PrototypeRequest,
	options?: ImportSessionOptions
): AppViewerFetcher | undefined {
	if (options?.sessionFetcher === null) return undefined;
	if (options?.sessionFetcher) return options.sessionFetcher;
	return native ? undefined : fallback;
}

/** Builds a fail-closed session comment sender only when transport and host are valid. */
export function createImportSessionSender(input: {
	project: string;
	revision: string;
	fallbackFetch: AppViewerFetcher;
	native?: PrototypeRequest;
	options?: ImportSessionOptions;
}): Review['sendToSession'] {
	const send = resolveSessionFetcher(input.fallbackFetch, input.native, input.options);
	const rawHost = input.options?.host ?? (input.native ? undefined : globalThis.location?.hostname);
	const host = normalizeSessionHost(rawHost);
	if (!send || !host) return undefined;
	return async (text, requestId, compare) => {
		await postImportSessionComment(send, {
			project: input.project,
			revision: input.revision,
			text,
			requestId,
			host,
			compare
		});
		return 'shared';
	};
}

function canAttachSession(review: Review, slug?: string): boolean {
	return Boolean(
		slug && review.comment && review.revision && review.latest !== false && !review.sendToSession
	);
}

/** Attaches a fail-closed bridge-backed session sender to a writable latest import review. */
export function attachImportSessionSender(
	review: Review,
	input: {
		slug?: string;
		access?: () => { nativeRequest?: PrototypeRequest; fetcher?: AppViewerFetcher };
		host?: string;
	}
): Review {
	if (!canAttachSession(review, input.slug)) return review;
	const resolved = input.access?.();
	const sessionFetcher = resolved?.nativeRequest ? (resolved.fetcher ?? null) : resolved?.fetcher;
	const sendToSession = createImportSessionSender({
		project: input.slug!,
		revision: review.revision!,
		fallbackFetch: globalThis.fetch.bind(globalThis),
		native: resolved?.nativeRequest,
		options: { sessionFetcher, host: input.host }
	});
	return sendToSession ? { ...review, sendToSession } : review;
}
