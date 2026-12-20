// @harness-uid u_djg3cju4tr
import type {
	AccountNativeCall,
	AccountNativeReply
} from '../../../../models/development-tooling/Environment.types';
import type { NativeProjectPreviewRequest } from '../../../../models/development-tooling/DesktopBridge.types';
import { decoded, failure, replyLimit } from './capacitorAccountCodec';
import {
	isPreviewObj,
	isHarnessCatalogRoute,
	isSafePreviewSegment,
	normalizeOptionalPreviewHost,
	normalizePreviewHost,
	onlyPreviewKeys,
	optionalFields,
	parsePreviewBody,
	refusedPreview,
	sanitizeServerError,
	textField
} from './projectPreviewValidation';

const slugRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,127}$/;
const versionRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/;
const commentIdRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,119}$/;
const readQueryKeys = ['version', 'host', 'part', 'page'];
const forbiddenPath = /[#\\]|\/\/|[\p{Cc}\s]/u;
const controlChars = /[\p{Cc}]/u;
const encoder = new TextEncoder();
const maxQueryValue = 2_048;
const queryMaxByKey: Record<string, number> = { version: 64, part: 120, page: 120 };

function parseCommentQueryValue(key: string, value: string): string {
	if (!value.trim() || value.length > maxQueryValue || controlChars.test(value))
		throw refusedPreview();
	if (key === 'host') return normalizePreviewHost(value, 253);
	if (value.trim().length > (queryMaxByKey[key] ?? 120)) throw refusedPreview();
	return value;
}

function parseCommentQuery(query: string): Record<string, string> {
	if (!query || query.includes(';') || /^&|&$|&&/.test(query)) throw refusedPreview();
	if (query === 'refresh=1') return { refresh: '1' };
	const params = new URLSearchParams(query);
	const out: Record<string, string> = {};
	for (const key of params.keys()) {
		if (!readQueryKeys.includes(key) || params.getAll(key).length !== 1) throw refusedPreview();
		out[key] = parseCommentQueryValue(key, params.get(key) ?? '');
	}
	if (!out.version) throw refusedPreview();
	return out;
}

function parseCreateCommentBody(raw: string): Record<string, unknown> {
	const allowed = [
		'commentId',
		'partId',
		'pageId',
		'versionId',
		'title',
		'body',
		'expectedRevision',
		'host',
		'idempotencyKey',
		'sendToSession',
		'compareVersion'
	];
	const row = parsePreviewBody(raw, allowed);
	if (row.sendToSession !== undefined && typeof row.sendToSession !== 'boolean')
		throw refusedPreview();
	const host = normalizeOptionalPreviewHost(row.host);
	return {
		commentId: textField(row, 'commentId', 120),
		partId: textField(row, 'partId', 120),
		pageId: textField(row, 'pageId', 120),
		versionId: textField(row, 'versionId', 64),
		body: textField(row, 'body', 4_000),
		expectedRevision: textField(row, 'expectedRevision', 64),
		...optionalFields(row, [
			['title', 0, 160],
			['idempotencyKey', 8, 128],
			['compareVersion', 1, 80]
		]),
		...(host !== undefined ? { host } : {}),
		...(row.sendToSession !== undefined ? { sendToSession: row.sendToSession } : {})
	};
}

function isPreviewPrefix(parts: string[]): boolean {
	return parts.length >= 5 && parts[0] === '' && parts[1] === 'api' && parts[2] === 'projects';
}

function hasValidPath(path: unknown): path is string {
	return typeof path === 'string' && path.startsWith('/api/projects/') && !forbiddenPath.test(path);
}

function parseSplitPath(path: unknown): { slug: string; route: string; query: string } {
	if (!hasValidPath(path)) throw refusedPreview();
	const q = path.indexOf('?');
	if (q !== -1 && path.indexOf('?', q + 1) !== -1) throw refusedPreview();
	const pathname = q === -1 ? path : path.slice(0, q);
	if (pathname.includes('%')) throw refusedPreview();
	const parts = pathname.split('/');
	if (!isPreviewPrefix(parts) || !isSafePreviewSegment(parts[3], slugRe)) throw refusedPreview();
	return {
		slug: parts[3],
		route: parts.slice(4).join('/'),
		query: q === -1 ? '' : path.slice(q + 1)
	};
}

const isSimpleGetRoute = (slug: string, route: string) =>
	route === 'apps' ||
	route === 'apps/builds' ||
	route === 'platforms' ||
	isHarnessCatalogRoute(slug, route);

function previewGetCall(slug: string, route: string, query: string): AccountNativeCall {
	const base = `/api/projects/${slug}`;
	if (!query && isSimpleGetRoute(slug, route)) return { method: 'GET', path: `${base}/${route}` };
	if (route === 'comments') {
		return query
			? { method: 'GET', path: `${base}/comments`, query: parseCommentQuery(query) }
			: { method: 'GET', path: `${base}/comments` };
	}
	throw refusedPreview();
}

function isOpenRoute(parts: string[]): boolean {
	return (
		parts.length === 4 &&
		parts[0] === 'apps' &&
		parts[1] === 'builds' &&
		parts[3] === 'open' &&
		isSafePreviewSegment(parts[2], versionRe)
	);
}

function isReplyRoute(parts: string[]): boolean {
	return (
		parts.length === 3 &&
		parts[0] === 'comments' &&
		parts[2] === 'reply' &&
		isSafePreviewSegment(parts[1], commentIdRe)
	);
}

function previewPostCall(slug: string, route: string, raw: string): AccountNativeCall {
	const base = `/api/projects/${slug}`;
	if (route === 'comments')
		return { method: 'POST', path: `${base}/comments`, body: parseCreateCommentBody(raw) };
	const parts = route.split('/');
	if (isOpenRoute(parts)) {
		const row = parsePreviewBody(raw, ['expectedRevision', 'idempotencyKey']);
		return {
			method: 'POST',
			path: `${base}/apps/builds/${parts[2]}/open`,
			body: {
				expectedRevision: textField(row, 'expectedRevision', 64),
				...optionalFields(row, [['idempotencyKey', 8, 128]])
			}
		};
	}
	if (isReplyRoute(parts)) {
		const row = parsePreviewBody(raw, ['body', 'expectedRevision', 'host', 'idempotencyKey']);
		const host = normalizeOptionalPreviewHost(row.host);
		return {
			method: 'POST',
			path: `${base}/comments/${parts[1]}/reply`,
			body: {
				body: textField(row, 'body', 4_000),
				expectedRevision: textField(row, 'expectedRevision', 64),
				...optionalFields(row, [['idempotencyKey', 8, 128]]),
				...(host !== undefined ? { host } : {})
			}
		};
	}
	throw refusedPreview();
}

/** Allowlists Hub project preview requests onto exact scoped Apps, Builds and Comments routes. */
export function projectPreviewCall(
	input: Parameters<NativeProjectPreviewRequest>[0]
): AccountNativeCall {
	if (!isPreviewObj(input)) throw refusedPreview();
	const row = input as Record<string, unknown>;
	const { slug, route, query } = parseSplitPath(row.path);
	if (row.method === 'GET' && onlyPreviewKeys(row, ['method', 'path']) && row.body === undefined)
		return previewGetCall(slug, route, query);
	if (
		row.method === 'POST' &&
		onlyPreviewKeys(row, ['method', 'path', 'body']) &&
		!query &&
		typeof row.body === 'string'
	)
		return previewPostCall(slug, route, row.body);
	throw refusedPreview();
}

/** Parses a Hub project preview reply safely without leaking non-JSON or 5xx error bodies. */
export function parsePreviewReply(status: number, text: string): { status: number; data: unknown } {
	if (encoder.encode(text).byteLength > replyLimit)
		throw failure(413, 'too-large', 'The Harness Hub answer exceeded the size limit.');
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		if (status >= 200 && status < 300)
			throw failure(0, 'unreadable', 'The Harness Hub sent an unreadable answer.');
		return { status, data: { error: status >= 500 ? 'unavailable' : 'unreadable' } };
	}
	if (status >= 500) return { status, data: sanitizeServerError(parsed) };
	return { status, data: parsed };
}

/** Parses a Capacitor AccountNativeReply for projectPreviewRequest without throwing on HTTP status. */
export function parsePreviewNativeReply(reply: AccountNativeReply): {
	status: number;
	data: unknown;
} {
	return parsePreviewReply(
		Number(reply.status) || 0,
		new TextDecoder().decode(decoded(reply.data, replyLimit))
	);
}
