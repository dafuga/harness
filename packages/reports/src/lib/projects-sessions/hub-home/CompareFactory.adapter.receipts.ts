import { z } from 'zod';
import type {
	CompareCommentReceiptSummary,
	CompareCommentRow,
	CompareReceiptScope,
	CompareValidReceipt
} from './CompareFactory.adapter.types';
import type { CompareCommentInput } from './CompareFactory.types';

const TASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,95}$/;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,63}$/;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{1,127}$/;

/** Strict verified version evidence schema aligned with CommentsServerFactory.relay.ts. */
export const COMMENT_VERSION_EVIDENCE_SCHEMA = z.strictObject({
	kind: z.enum(['commit', 'build', 'release', 'run', 'prototype']),
	ref: z.string().regex(REF_RE),
	verifiedAt: z.string().datetime(),
	verified: z.literal(true),
	version: z.string().regex(VERSION_RE),
	taskId: z.string().regex(TASK_ID_RE),
	projectId: z.string().min(1).max(120),
	commentId: z.string().min(1).max(120),
	revision: z.string().min(1).max(64)
});

/** Strict Tracker comment-task receipt schema aligned with CommentsServerFactory.relay.ts. */
export const COMMENT_TASK_RECEIPT_SCHEMA = z.strictObject({
	receiptId: z.string().trim().min(1).max(128),
	taskId: z.string().regex(TASK_ID_RE),
	idempotencyKey: z.string().regex(KEY_RE),
	projectId: z.string().min(1).max(120),
	commentId: z.string().min(1).max(120),
	revision: z.string().min(1).max(64),
	state: z.enum(['queued', 'working', 'updated', 'answered', 'refused', 'unconfirmed']),
	replayed: z.boolean(),
	recordedAt: z.string().datetime(),
	compareVersion: z.string().trim().min(1).max(80).optional(),
	version: z.string().regex(VERSION_RE).optional(),
	evidence: z.unknown().optional(),
	reason: z.string().trim().max(240).optional()
});

const COMMENT_ROW_SCHEMA = z.object({
	id: z.string().trim().min(1),
	projectId: z.string().trim().min(1).optional(),
	partId: z.string().optional(),
	pageId: z.string().optional(),
	versionId: z.string().optional(),
	authorId: z.string().optional(),
	authorKind: z.enum(['person', 'agent']).optional(),
	body: z.string().optional(),
	revision: z.string().optional(),
	visible: z.boolean().optional(),
	createdAt: z.string().optional(),
	status: z.enum(['waiting', 'work', 'working', 'updated', 'answered', 'done', 'ok', 'resolved']),
	comparedWith: z.string().nullable().optional(),
	readyVersion: z.string().nullable().optional(),
	finalVersion: z.string().nullable().optional(),
	waitingForOk: z.boolean().optional(),
	taskReceipt: z.unknown().optional(),
	updatedVersion: z.string().trim().min(1).max(64).optional(),
	verifiedEvidence: z.unknown().optional(),
	progressStage: z.enum(['sent', 'working', 'version-ready', 'shown-in-compare']).optional()
});

/** Real CommentsServerFactory GET /api/projects/[project]/comments envelope. */
export const COMMENTS_LIST_SCHEMA = z.object({
	comments: z.array(COMMENT_ROW_SCHEMA),
	replies: z.array(z.unknown()).optional(),
	receipts: z.record(z.string(), z.unknown()).optional()
});

const matchesScope = (row: CompareReceiptScope, exp: CompareReceiptScope): boolean =>
	(!exp.projectId || row.projectId === exp.projectId) &&
	(!exp.commentId || row.commentId === exp.commentId) &&
	(!exp.revision || row.revision === exp.revision) &&
	(!exp.taskId || row.taskId === exp.taskId) &&
	(!exp.version || row.version === exp.version);

const normalizeBeforeVersion = (versionId: string | undefined): string | null => {
	const raw = versionId?.trim();
	if (!raw) return null;
	const sep = raw.indexOf('::');
	const version = sep < 0 ? raw : raw.slice(sep + 2).trim();
	return version && version !== 'unversioned' ? version : null;
};

const parseScopedReceipt = (raw: unknown, exp: CompareReceiptScope): CompareValidReceipt | null => {
	const parsed = COMMENT_TASK_RECEIPT_SCHEMA.safeParse(raw);
	return parsed.success && matchesScope(parsed.data, exp) ? parsed.data : null;
};

const verifyEvidenceVersion = (raw: unknown, exp: CompareReceiptScope): string | null => {
	const parsed = COMMENT_VERSION_EVIDENCE_SCHEMA.safeParse(raw);
	return parsed.success && matchesScope(parsed.data, exp) ? parsed.data.version : null;
};

function resolveVerifiedVersion(
	row: CompareCommentRow,
	receipt: CompareValidReceipt | null,
	pid?: string
) {
	const base = {
		projectId: pid ?? row.projectId,
		commentId: row.id,
		revision: row.revision,
		taskId: receipt?.taskId
	};
	if (row.verifiedEvidence !== undefined) {
		const hit = verifyEvidenceVersion(row.verifiedEvidence, {
			...base,
			version: row.updatedVersion ?? receipt?.version
		});
		if (hit) return hit;
	}
	return receipt?.evidence !== undefined
		? verifyEvidenceVersion(receipt.evidence, { ...base, version: receipt.version })
		: null;
}

const hasClaim = (row: CompareCommentRow, r: CompareValidReceipt | null): boolean =>
	[row.updatedVersion, row.verifiedEvidence, r?.version, r?.evidence].some((v) => v !== undefined);

const buildSummary = (
	r: CompareValidReceipt,
	verifiedVersion: string | null
): CompareCommentReceiptSummary => ({
	commentId: r.commentId,
	taskId: r.taskId,
	idempotencyKey: r.idempotencyKey,
	state: r.state,
	...(r.compareVersion ? { compareVersion: r.compareVersion } : {}),
	...(verifiedVersion ? { verifiedVersion } : {}),
	...(r.reason ? { reason: r.reason } : {})
});

const resolveRowReceipt = (
	row: CompareCommentRow,
	map: Map<string, CompareValidReceipt>,
	pid?: string
) => {
	const scope = { projectId: pid ?? row.projectId, commentId: row.id, revision: row.revision };
	const fallback = map.get(row.id);
	return (
		parseScopedReceipt(row.taskReceipt, scope) ??
		(fallback && matchesScope(fallback, scope) ? fallback : null)
	);
};

const isTerminal = (s: CompareCommentRow['status']) => s === 'resolved' || s === 'done';

const deriveStatus = (
	status: CompareCommentRow['status'],
	r: CompareValidReceipt | null,
	verified: string | null
) => {
	const state = r?.state;
	if (isTerminal(status)) return status;
	if (verified && (status === 'updated' || state === 'updated')) return 'updated';
	if (status === 'waiting' && state === 'working') return 'working';
	return state === 'answered' ? 'answered' : status;
};

const pickVer = (verified: string | null, trusted: boolean, fb: string | null | undefined) =>
	verified ?? (trusted ? (fb ?? null) : null);

function projectRow(row: CompareCommentRow, map: Map<string, CompareValidReceipt>, pid?: string) {
	const receipt = resolveRowReceipt(row, map, pid);
	const verified = resolveVerifiedVersion(row, receipt, pid);
	const trusted = !hasClaim(row, receipt);
	return {
		input: {
			id: row.id,
			status: deriveStatus(row.status, receipt, verified),
			comparedWith: row.comparedWith ?? receipt?.compareVersion ?? null,
			readyVersion: pickVer(verified, trusted, row.readyVersion),
			finalVersion: pickVer(verified, trusted, row.finalVersion),
			version: normalizeBeforeVersion(row.versionId),
			waitingForOk: row.waitingForOk
		},
		summary: receipt ? buildSummary(receipt, verified) : null
	};
}

const shouldInclude = (row: CompareCommentRow, pid?: string) =>
	row.visible !== false && (!pid || !row.projectId || row.projectId === pid);

/** Extract visible comments and verified receipt summaries, rejecting unverified version claims. */
export function extractCompareComments(raw: unknown, expectedProjectId?: string) {
	const parsed = COMMENTS_LIST_SCHEMA.safeParse(raw);
	if (!parsed.success)
		return {
			comments: [] as CompareCommentInput[],
			commentReceipts: {} as Record<string, CompareCommentReceiptSummary>
		};
	const map = new Map<string, CompareValidReceipt>();
	for (const entry of Object.values(parsed.data.receipts ?? {})) {
		const valid = parseScopedReceipt(entry, { projectId: expectedProjectId });
		if (valid) map.set(valid.commentId, valid);
	}
	const comments: CompareCommentInput[] = [];
	const commentReceipts: Record<string, CompareCommentReceiptSummary> = {};
	for (const row of parsed.data.comments) {
		if (!shouldInclude(row, expectedProjectId)) continue;
		const projected = projectRow(row, map, expectedProjectId);
		comments.push(projected.input);
		if (projected.summary) commentReceipts[row.id] = projected.summary;
	}
	return { comments, commentReceipts };
}

/** Map visible server comments into CompareCommentInput records using strict evidence checks. */
export const mapCompareComments = (
	raw: unknown,
	expectedProjectId?: string
): readonly CompareCommentInput[] => extractCompareComments(raw, expectedProjectId).comments;
