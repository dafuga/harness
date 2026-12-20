import type { CommentTaskEvidence, CommentTaskEvidenceKind } from './commentTasks.types';

const TASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,95}$/;
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,63}$/;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{1,127}$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;

const ALLOWED_EVIDENCE_KEYS = new Set([
	'kind',
	'ref',
	'verifiedAt',
	'verified',
	'version',
	'taskId',
	'projectId',
	'commentId',
	'revision'
]);

const EVIDENCE_KINDS = new Set<string>(['commit', 'build', 'release', 'run', 'prototype']);

/** Strips control characters and caps length so comment text stays strictly plain data. */
export function sanitizeCommentText(raw: string, maxLen: number): string {
	let cleaned = '';
	for (let i = 0; i < raw.length; i++) {
		const code = raw.charCodeAt(i);
		cleaned += code < 32 || code === 127 ? ' ' : raw[i];
	}
	return cleaned.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/** Returns true when a value is a non-null, non-array object. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates verified evidence strictly bound to the task and immutable comment scope. */
export function parseVerifiedEvidence(
	raw: unknown,
	expected: { taskId: string; projectId: string; commentId: string; revision: string }
): CommentTaskEvidence | undefined {
	if (!isPlainRecord(raw)) return undefined;
	if (Object.keys(raw).some((key) => !ALLOWED_EVIDENCE_KEYS.has(key))) return undefined;
	if (!hasValidEvidenceFields(raw) || !matchesEvidenceScope(raw, expected)) return undefined;
	return {
		kind: raw.kind as CommentTaskEvidenceKind,
		ref: raw.ref as string,
		verifiedAt: raw.verifiedAt as string,
		verified: true,
		version: raw.version as string,
		taskId: expected.taskId,
		projectId: expected.projectId,
		commentId: expected.commentId,
		revision: expected.revision
	};
}

function hasValidEvidenceFields(raw: Record<string, unknown>): boolean {
	return hasValidEvidenceMeta(raw) && hasValidEvidenceRef(raw);
}

function hasValidEvidenceMeta(raw: Record<string, unknown>): boolean {
	return (
		raw.verified === true &&
		typeof raw.kind === 'string' &&
		EVIDENCE_KINDS.has(raw.kind) &&
		typeof raw.verifiedAt === 'string' &&
		ISO_UTC_RE.test(raw.verifiedAt) &&
		!Number.isNaN(Date.parse(raw.verifiedAt))
	);
}

function hasValidEvidenceRef(raw: Record<string, unknown>): boolean {
	return (
		typeof raw.ref === 'string' &&
		REF_RE.test(raw.ref) &&
		typeof raw.version === 'string' &&
		VERSION_RE.test(raw.version) &&
		typeof raw.taskId === 'string' &&
		TASK_ID_RE.test(raw.taskId)
	);
}

function matchesEvidenceScope(
	raw: Record<string, unknown>,
	expected: { taskId: string; projectId: string; commentId: string; revision: string }
): boolean {
	return (
		raw.taskId === expected.taskId &&
		raw.projectId === expected.projectId &&
		raw.commentId === expected.commentId &&
		raw.revision === expected.revision
	);
}
