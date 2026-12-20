import { readCompareSources } from './CompareFactory.adapter';
import type {
	CompareRefreshOutcome,
	CompareRefreshWatchOptions,
	CompareSourcesRefreshOptions,
	CompareSourcesRefreshResult,
	CompareSourcesSuccess,
	CompareWatchCtx
} from './CompareFactory.adapter.types';
import type { CompareCommentInput } from './CompareFactory.types';

export const DEFAULT_REFRESH_INTERVAL_MS = 5_000;
export const MAX_REFRESH_INTERVAL_MS = 60_000;
export const DEFAULT_MAX_REFRESH_ATTEMPTS = 12;
export const DEFAULT_MAX_CONSECUTIVE_ERRORS = 3;

const TERMINAL_COMMENT_STATUSES = new Set(['resolved', 'done', 'answered']);
const TERMINAL_RECEIPT_STATES = new Set(['refused', 'answered']);

function hasVersionInSource(source: CompareSourcesSuccess, version: string): boolean {
	if (source.builds.some((b) => b.version === version)) return true;
	if (source.environments.some((e) => e.version === version)) return true;
	return source.prototypeVersions.some((p) => p.revision === version || p.version === version);
}

function isUpdatedAwaitingVersion(
	comment: CompareCommentInput,
	source: CompareSourcesSuccess,
	verifiedVersion?: string
): boolean {
	const ready = comment.readyVersion ?? verifiedVersion;
	return Boolean(ready && !hasVersionInSource(source, ready));
}

function isCommentActive(comment: CompareCommentInput, source: CompareSourcesSuccess): boolean {
	if (!comment.comparedWith || TERMINAL_COMMENT_STATUSES.has(comment.status)) return false;
	const receipt = source.commentReceipts?.[comment.id];
	if (receipt && TERMINAL_RECEIPT_STATES.has(receipt.state)) return false;
	const updated = comment.status === 'updated' || receipt?.state === 'updated';
	return updated ? isUpdatedAwaitingVersion(comment, source, receipt?.verifiedVersion) : true;
}

/** True when any comparison comment is pending progress or awaits a verified build/version. */
export const hasActiveCompareComments = (source: CompareSourcesSuccess): boolean =>
	source.comments.some((comment) => isCommentActive(comment, source));

const sourceSignature = (source: CompareSourcesSuccess): string =>
	JSON.stringify({
		revision: source.revision,
		buildsRevision: source.buildsRevision,
		environments: source.environments,
		builds: source.builds,
		prototypeVersions: source.prototypeVersions,
		comments: source.comments,
		commentReceipts: source.commentReceipts ?? {}
	});

function resolveSlug(source: CompareSourcesSuccess, slug?: string | null): string | undefined {
	if (slug === null) return undefined;
	if (slug !== undefined) return slug.trim() || undefined;
	return source.prototypeVersions[0]?.planId ?? source.projectId;
}

/** Compare two source snapshots and report newly arrived builds, prototype versions and changes. */
export function diffCompareSources(prev: CompareSourcesSuccess, next: CompareSourcesSuccess) {
	const seenBuilds = new Set(prev.builds.map((b) => b.version));
	const seenProtos = new Set(prev.prototypeVersions.map((p) => p.revision ?? p.version));
	return {
		changed: sourceSignature(prev) !== sourceSignature(next),
		newBuilds: next.builds.filter((b) => !seenBuilds.has(b.version)),
		newPrototypeVersions: next.prototypeVersions.filter(
			(p) => !seenProtos.has(p.revision ?? p.version)
		)
	};
}

/** Perform one cancellable refresh=1 signed readback and diff new builds/versions. */
export async function refreshCompareSources(
	source: CompareSourcesSuccess,
	options?: CompareSourcesRefreshOptions
): Promise<CompareSourcesRefreshResult> {
	const result = await readCompareSources({
		projectId: source.projectId,
		prototypeProjectSlug: resolveSlug(source, options?.slug),
		refresh: true,
		fetcher: options?.fetcher,
		signal: options?.signal
	});
	if (!result.ok) {
		return {
			ok: false,
			aborted: Boolean(result.aborted),
			reason: result.reason,
			status: result.status,
			message: result.message
		};
	}
	const diff = diffCompareSources(source, result);
	return { ok: true, source: result, hasActive: hasActiveCompareComments(result), ...diff };
}

function finishWatch(ctx: CompareWatchCtx, outcome: CompareRefreshOutcome, error?: string): void {
	if (ctx.stopped) return;
	ctx.stopped = true;
	if (ctx.timer !== null) clearTimeout(ctx.timer);
	ctx.timer = null;
	ctx.inFlight?.abort();
	ctx.inFlight = null;
	ctx.options.signal?.removeEventListener('abort', ctx.onAbort);
	ctx.options.onDone?.(outcome, { attempts: ctx.attempts, ...(error ? { error } : {}) });
}

function scheduleWatch(ctx: CompareWatchCtx): void {
	if (ctx.stopped) return;
	if (ctx.attempts >= ctx.maxAttempts) {
		finishWatch(ctx, 'exhausted');
		return;
	}
	ctx.timer = setTimeout(() => {
		ctx.timer = null;
		void runWatchAttempt(ctx);
	}, ctx.intervalMs);
}

async function runWatchAttempt(ctx: CompareWatchCtx): Promise<void> {
	if (ctx.stopped || ctx.inFlight) return;
	ctx.attempts += 1;
	const controller = new AbortController();
	ctx.inFlight = controller;
	const res = await refreshCompareSources(ctx.source, {
		slug: ctx.options.slug,
		fetcher: ctx.options.fetcher,
		signal: controller.signal
	});
	if (ctx.stopped) return;
	ctx.inFlight = null;
	if (!res.ok) {
		if (res.aborted) return finishWatch(ctx, 'cancelled');
		ctx.consecutiveErrors += 1;
		return ctx.consecutiveErrors >= ctx.maxErrors
			? finishWatch(ctx, 'error', res.message)
			: scheduleWatch(ctx);
	}
	ctx.consecutiveErrors = 0;
	ctx.source = res.source;
	if (res.changed) {
		ctx.options.onUpdate({
			source: res.source,
			changed: res.changed,
			hasActive: res.hasActive,
			attempt: ctx.attempts,
			maxAttempts: ctx.maxAttempts,
			newBuilds: res.newBuilds,
			newPrototypeVersions: res.newPrototypeVersions
		});
	}
	return res.hasActive ? scheduleWatch(ctx) : finishWatch(ctx, 'settled');
}

/** Start a bounded, single-flight, cancellable refresh=1 polling loop for active compare comments. */
export function watchCompareSources(
	initialSource: CompareSourcesSuccess,
	options: CompareRefreshWatchOptions
): () => void {
	const ctx: CompareWatchCtx = {
		source: initialSource,
		stopped: false,
		attempts: 0,
		consecutiveErrors: 0,
		timer: null,
		inFlight: null,
		maxAttempts: Math.max(1, options.maxAttempts ?? DEFAULT_MAX_REFRESH_ATTEMPTS),
		maxErrors: Math.max(1, options.maxConsecutiveErrors ?? DEFAULT_MAX_CONSECUTIVE_ERRORS),
		intervalMs: Math.min(
			MAX_REFRESH_INTERVAL_MS,
			Math.max(0, options.intervalMs ?? DEFAULT_REFRESH_INTERVAL_MS)
		),
		options,
		onAbort: () => finishWatch(ctx, 'cancelled')
	};
	if (options.signal?.aborted) {
		finishWatch(ctx, 'cancelled');
		return () => {};
	}
	if (!options.refreshFirst && !hasActiveCompareComments(initialSource)) {
		options.onDone?.('settled', { attempts: 0 });
		return () => {};
	}
	options.signal?.addEventListener('abort', ctx.onAbort, { once: true });
	scheduleWatch(ctx);
	return ctx.onAbort;
}
