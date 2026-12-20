// @harness-uid u_djg3cju4tr
import type {
	AccountNativeCall,
	AccountNativeReply
} from '../../../../models/development-tooling/Environment.types';
import type { NativeProjectPreviewRequest } from '../../../../models/development-tooling/DesktopBridge.types';
import { decoded, failure, replyLimit } from './capacitorAccountCodec';

const slugRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,127}$/;
const versionRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/;
const commentIdRe = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,119}$/;
const readQueryKeys = ['version', 'host', 'part', 'page'];
const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);
const forbiddenPath = /[#\\]|%2e|%2f|%5c|\/\/|[\x00-\x1f\x7f\s]/i;
const controlChars = /[\x00-\x1f\x7f]/;
const encoder = new TextEncoder();
const maxBodyBytes = 65_536;
const maxQueryValue = 2_048;

const refused = () =>
	failure(400, 'request-refused', 'This project preview request is not allowed.');
const isObj = (v: unknown): v is Record<string, unknown> =>
	v !== null && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (row: Record<string, unknown>, allowed: readonly string[]) =>
	Object.keys(row).every((k) => !forbiddenKeys.has(k) && allowed.includes(k));

function textField(row: Record<string, unknown>, key: string, max: number, min = 1): string {
	const raw = row[key];
	if (typeof raw !== 'string') throw refused();
	const trimmed = raw.trim();
	if (trimmed.length < min || trimmed.length > max || controlChars.test(trimmed)) throw refused();
	return trimmed;
}

function optionalFields(
	row: Record<string, unknown>,
	specs: readonly [string, number, number][]
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [key, min, max] of specs) {
		if (row[key] !== undefined) out[key] = textField(row, key, max, min);
	}
	return out;
}

function parseBody(raw: string, allowed: readonly string[]): Record<string, unknown> {
	const bytes = encoder.encode(raw).byteLength;
	if (bytes < 1 || bytes > maxBodyBytes) throw refused();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw refused();
	}
	if (!isObj(parsed) || !onlyKeys(parsed, allowed)) throw refused();
	return parsed;
}

function parseCommentQuery(query: string): Record<string, string> {
	if (!query || query.includes(';') || /^&|&$|&&/.test(query)) throw refused();
	if (query === 'refresh=1') return { refresh: '1' };
	const params = new URLSearchParams(query);
	const out: Record<string, string> = {};
	for (const key of params.keys()) {
		if (!readQueryKeys.includes(key) || params.getAll(key).length !== 1) throw refused();
		const value = params.get(key) ?? '';
		if (!value.trim() || value.length > maxQueryValue || controlChars.test(value)) throw refused();
		out[key] = value;
	}
	if (!out.version) throw refused();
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
	const row = parseBody(raw, allowed);
	if (row.sendToSession !== undefined && typeof row.sendToSession !== 'boolean') throw refused();
	return {
		commentId: textField(row, 'commentId', 120),
		partId: textField(row, 'partId', 120),
		pageId: textField(row, 'pageId', 120),
		versionId: textField(row, 'versionId', 64),
		body: textField(row, 'body', 4_000),
		expectedRevision: textField(row, 'expectedRevision', 64),
		...optionalFields(row, [
			['title', 0, 160],
			['host', 0, 160],
			['idempotencyKey', 8, 128],
			['compareVersion', 1, 80]
		]),
		...(row.sendToSession !== undefined ? { sendToSession: row.sendToSession } : {})
	};
}

function parseSplitPath(path: unknown): { slug: string; route: string; query: string } {
	if (typeof path !== 'string' || !path.startsWith('/api/projects/') || forbiddenPath.test(path))
		throw refused();
	const q = path.indexOf('?');
	if (q !== -1 && path.indexOf('?', q + 1) !== -1) throw refused();
	const parts = (q === -1 ? path : path.slice(0, q)).split('/');
	if (parts.length < 5 || parts[0] !== '' || parts[1] !== 'api' || parts[2] !== 'projects')
		throw refused();
	if (!slugRe.test(parts[3])) throw refused();
	return {
		slug: parts[3],
		route: parts.slice(4).join('/'),
		query: q === -1 ? '' : path.slice(q + 1)
	};
}

function previewGetCall(slug: string, route: string, query: string): AccountNativeCall {
	const base = `/api/projects/${slug}`;
	if (route === 'apps' && !query) return { method: 'GET', path: `${base}/apps` };
	if (route === 'apps/builds' && !query) return { method: 'GET', path: `${base}/apps/builds` };
	if (route === 'comments') {
		return query
			? { method: 'GET', path: `${base}/comments`, query: parseCommentQuery(query) }
			: { method: 'GET', path: `${base}/comments` };
	}
	throw refused();
}

function previewPostCall(slug: string, route: string, raw: string): AccountNativeCall {
	const base = `/api/projects/${slug}`;
	if (route === 'comments')
		return { method: 'POST', path: `${base}/comments`, body: parseCreateCommentBody(raw) };
	const parts = route.split('/');
	if (parts.length === 4 && parts[0] === 'apps' && parts[1] === 'builds' && parts[3] === 'open') {
		if (!versionRe.test(parts[2])) throw refused();
		const row = parseBody(raw, ['expectedRevision', 'idempotencyKey']);
		return {
			method: 'POST',
			path: `${base}/apps/builds/${parts[2]}/open`,
			body: {
				expectedRevision: textField(row, 'expectedRevision', 64),
				...optionalFields(row, [['idempotencyKey', 8, 128]])
			}
		};
	}
	if (parts.length === 3 && parts[0] === 'comments' && parts[2] === 'reply') {
		if (!commentIdRe.test(parts[1])) throw refused();
		const row = parseBody(raw, ['body', 'expectedRevision', 'host', 'idempotencyKey']);
		return {
			method: 'POST',
			path: `${base}/comments/${parts[1]}/reply`,
			body: {
				body: textField(row, 'body', 4_000),
				expectedRevision: textField(row, 'expectedRevision', 64),
				...optionalFields(row, [
					['host', 0, 160],
					['idempotencyKey', 8, 128]
				])
			}
		};
	}
	throw refused();
}

/** Allowlists Hub project preview requests onto exact scoped Apps, Builds and Comments routes. */
export function projectPreviewCall(
	input: Parameters<NativeProjectPreviewRequest>[0]
): AccountNativeCall {
	if (!isObj(input)) throw refused();
	const row = input as Record<string, unknown>;
	const { slug, route, query } = parseSplitPath(row.path);
	if (row.method === 'GET' && onlyKeys(row, ['method', 'path']) && row.body === undefined)
		return previewGetCall(slug, route, query);
	if (
		row.method === 'POST' &&
		onlyKeys(row, ['method', 'path', 'body']) &&
		!query &&
		typeof row.body === 'string'
	)
		return previewPostCall(slug, route, row.body);
	throw refused();
}

/** Parses a Hub project preview reply safely without leaking non-JSON error bodies. */
export function parsePreviewReply(status: number, text: string): { status: number; data: unknown } {
	if (encoder.encode(text).byteLength > replyLimit)
		throw failure(413, 'too-large', 'The Harness Hub answer exceeded the size limit.');
	try {
		return { status, data: JSON.parse(text) };
	} catch {
		if (status >= 200 && status < 300)
			throw failure(0, 'unreadable', 'The Harness Hub sent an unreadable answer.');
		return { status, data: { error: 'unreadable' } };
	}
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
