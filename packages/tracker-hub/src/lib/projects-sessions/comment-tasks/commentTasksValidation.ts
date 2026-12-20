import type {
	CommentTaskIntentInput,
	CommentTaskLookupQuery,
	ParseResult
} from './commentTasks.types';
import { isPlainRecord, sanitizeCommentText } from './commentTasksEvidence';

const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const TRACKER_PROJECT_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$/;

const ALLOWED_POST_KEYS = new Set([
	'kind',
	'idempotencyKey',
	'projectId',
	'commentId',
	'partId',
	'pageId',
	'versionId',
	'revision',
	'requesterId',
	'agentId',
	'title',
	'summary',
	'compareVersion'
]);

const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Parses strict JSON mapping of Hub projectId -> Tracker project name. Fails closed. */
export function parseProjectMap(raw: unknown): ReadonlyMap<string, string> {
	const map = new Map<string, string>();
	if (typeof raw !== 'string' || !raw.trim()) return map;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return map;
	}
	if (!isPlainRecord(parsed)) return map;
	for (const [projectId, trackerProject] of Object.entries(parsed)) {
		if (!isValidMapEntry(projectId, trackerProject)) return new Map<string, string>();
		map.set(projectId, trackerProject.trim());
	}
	return map;
}

/** Validates the strict allowlist POST payload matching CommentsServerFactory.relay.types.ts. */
export function parseCommentTaskPayload(rawBody: string): ParseResult<CommentTaskIntentInput> {
	const parsed = parseJsonRecord(rawBody);
	if (!parsed.ok) return parsed;
	const record = parsed.value;
	const unexpected = Object.keys(record).find((key) => !ALLOWED_POST_KEYS.has(key));
	if (unexpected) return { ok: false, error: `unexpected field: ${unexpected}` };
	if (record.kind !== 'comment-task-intent') {
		return { ok: false, error: 'kind must be comment-task-intent' };
	}
	return buildValidatedIntent(record);
}

/** Validates GET query parameters for signed receipt readback. */
export function parseCommentTaskLookup(
	query: URLSearchParams
): ParseResult<CommentTaskLookupQuery> {
	const projectId = readBoundedId(query.get('projectId'), 120);
	const idempotencyKey = query.get('idempotencyKey') ?? '';
	if (!projectId) return { ok: false, error: 'invalid projectId' };
	if (!KEY_RE.test(idempotencyKey)) return { ok: false, error: 'invalid idempotencyKey' };
	return { ok: true, value: { projectId, idempotencyKey } };
}

function buildValidatedIntent(
	record: Record<string, unknown>
): ParseResult<CommentTaskIntentInput> {
	const idempotencyKey = typeof record.idempotencyKey === 'string' ? record.idempotencyKey : '';
	if (!KEY_RE.test(idempotencyKey)) return { ok: false, error: 'invalid idempotencyKey' };
	const ids = readIntentIds(record);
	if (!ids) return { ok: false, error: 'invalid comment task references' };
	const text = readIntentText(record);
	if (!text) return { ok: false, error: 'invalid title, summary, or compareVersion' };
	return {
		ok: true,
		value: {
			kind: 'comment-task-intent',
			idempotencyKey,
			...ids,
			title: text.title,
			summary: text.summary,
			...(text.compareVersion ? { compareVersion: text.compareVersion } : {})
		}
	};
}

function readIntentIds(record: Record<string, unknown>) {
	const projectId = readBoundedId(record.projectId, 120);
	const commentId = readBoundedId(record.commentId, 120);
	const partId = readBoundedId(record.partId, 160);
	const pageId = readBoundedId(record.pageId, 160);
	const versionId = readBoundedId(record.versionId, 160);
	const revision = readBoundedId(record.revision, 64);
	const requesterId = readBoundedId(record.requesterId, 120);
	const agentId = readBoundedId(record.agentId, 120);
	if (
		!projectId ||
		!commentId ||
		!partId ||
		!pageId ||
		!versionId ||
		!revision ||
		!requesterId ||
		!agentId
	) {
		return undefined;
	}
	return { projectId, commentId, partId, pageId, versionId, revision, requesterId, agentId };
}

function readIntentText(record: Record<string, unknown>) {
	if (typeof record.title !== 'string' || typeof record.summary !== 'string') return undefined;
	const title = sanitizeCommentText(record.title, 160);
	const summary = sanitizeCommentText(record.summary, 4000);
	if (!title || !summary) return undefined;
	if (record.compareVersion !== undefined && typeof record.compareVersion !== 'string') {
		return undefined;
	}
	const compareVersion =
		typeof record.compareVersion === 'string' ? sanitizeCommentText(record.compareVersion, 80) : '';
	return { title, summary, ...(compareVersion ? { compareVersion } : {}) };
}

function isValidMapEntry(projectId: string, trackerProject: unknown): trackerProject is string {
	return (
		!FORBIDDEN_MAP_KEYS.has(projectId) &&
		readBoundedId(projectId, 120) === projectId &&
		typeof trackerProject === 'string' &&
		TRACKER_PROJECT_RE.test(trackerProject.trim())
	);
}

function readBoundedId(value: unknown, maxLen: number): string | undefined {
	if (typeof value !== 'string') return undefined;
	const cleaned = value.trim();
	if (!cleaned || cleaned.length > maxLen) return undefined;
	for (let i = 0; i < cleaned.length; i++) {
		const code = cleaned.charCodeAt(i);
		if (code < 32 || code === 127) return undefined;
	}
	return cleaned;
}

function parseJsonRecord(rawBody: string): ParseResult<Record<string, unknown>> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBody);
	} catch {
		return { ok: false, error: 'invalid JSON body' };
	}
	if (!isPlainRecord(parsed)) return { ok: false, error: 'expected JSON object' };
	return { ok: true, value: parsed };
}
