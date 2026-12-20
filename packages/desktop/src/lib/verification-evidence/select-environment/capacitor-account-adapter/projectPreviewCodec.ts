// @harness-uid u_djg3cju4tr
import type { AccountNativeCall } from '../../../../models/development-tooling/Environment.types';
import type { NativeProjectPreviewRequest } from '../../../../models/development-tooling/DesktopBridge.types';
import { failure } from './capacitorAccountCodec';
import {
	buildOpenBody,
	commentCreateBody,
	commentReplyBody,
	isValidHostname,
	safeText
} from './projectPreviewBodyCodec';

const getKeys = ['method', 'path'] as const;
const postKeys = ['method', 'path', 'body'] as const;
const queryKeys = ['version', 'host', 'part', 'page'] as const;
const slugRe = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}$/;
const versionRe = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/;
const controlRe = /[\p{Cc}]/u;

export const refusedProjectPreview = () =>
	failure(400, 'request-refused', 'This project preview request is not allowed.');

const hasOnlyKeys = (row: Record<string, unknown>, allowed: readonly string[]) =>
	Object.keys(row).every((key) => allowed.includes(key));

const isSegment = (value: string, re: RegExp) => re.test(value) && !value.includes('..');
const hasUnsafePathChars = (raw: string) =>
	raw.includes('#') || raw.includes('\\') || controlRe.test(raw);
const isAppsReadRoute = (rest: string[]) =>
	(rest.length === 1 && rest[0] === 'apps') ||
	(rest.length === 2 && rest[0] === 'apps' && rest[1] === 'builds');
const isBuildOpenRoute = (rest: string[]) =>
	rest.length === 4 &&
	rest[0] === 'apps' &&
	rest[1] === 'builds' &&
	rest[3] === 'open' &&
	isSegment(rest[2], versionRe);
const isReplyRoute = (rest: string[]) =>
	rest.length === 3 && rest[0] === 'comments' && rest[2] === 'reply' && isSegment(rest[1], slugRe);

function splitPreviewPath(raw: unknown): { pathname: string; rawQuery: string | null } {
	if (typeof raw !== 'string' || !raw.startsWith('/api/projects/') || hasUnsafePathChars(raw))
		throw refusedProjectPreview();
	const mark = raw.indexOf('?');
	const pathname = mark === -1 ? raw : raw.slice(0, mark);
	const rawQuery = mark === -1 ? null : raw.slice(mark + 1);
	if (pathname.includes('%') || /\s/.test(pathname) || rawQuery === '')
		throw refusedProjectPreview();
	return { pathname, rawQuery };
}

function previewParts(pathname: string): { slug: string; rest: string[] } {
	const parts = pathname.split('/');
	if (parts.length < 5 || parts[0] !== '' || parts[1] !== 'api' || parts[2] !== 'projects')
		throw refusedProjectPreview();
	if (!isSegment(parts[3], slugRe)) throw refusedProjectPreview();
	return { slug: parts[3], rest: parts.slice(4) };
}

function commentQueryField(key: string, raw: string): string {
	const value = raw.trim();
	if (!value || raw.length > 2048 || controlRe.test(raw)) throw refusedProjectPreview();
	if (key === 'version') {
		if (value.length > 64) throw refusedProjectPreview();
		return value;
	}
	if (key === 'host') {
		const lower = value.toLowerCase();
		if (!isValidHostname(lower)) throw refusedProjectPreview();
		return lower;
	}
	if (value.length > 120) throw refusedProjectPreview();
	return value;
}

function parseCommentsQuery(rawQuery: string | null): Record<string, string> | undefined {
	if (rawQuery === null) return undefined;
	if (rawQuery === 'refresh=1') return { refresh: '1' };
	const params = new URLSearchParams(rawQuery);
	const keys = [...params.keys()];
	if (!keys.length || keys.some((key) => !(queryKeys as readonly string[]).includes(key)))
		throw refusedProjectPreview();
	const seen = new Set<string>();
	const query: Record<string, string> = {};
	for (const [key, value] of params.entries()) {
		if (seen.has(key)) throw refusedProjectPreview();
		seen.add(key);
		query[key] = commentQueryField(key, value);
	}
	if (!query.version) throw refusedProjectPreview();
	return query;
}

function previewGetCall(row: Record<string, unknown>): AccountNativeCall {
	if (!hasOnlyKeys(row, getKeys)) throw refusedProjectPreview();
	const { pathname, rawQuery } = splitPreviewPath(row.path);
	const { rest } = previewParts(pathname);
	if (isAppsReadRoute(rest) && rawQuery === null) return { method: 'GET', path: pathname };
	if (rest.length === 1 && rest[0] === 'comments') {
		const query = parseCommentsQuery(rawQuery);
		return query ? { method: 'GET', path: pathname, query } : { method: 'GET', path: pathname };
	}
	throw refusedProjectPreview();
}

function postBodyForRoute(rest: string[], rawBody: string): Record<string, unknown> {
	if (isBuildOpenRoute(rest)) return buildOpenBody(rawBody);
	if (rest.length === 1 && rest[0] === 'comments') return commentCreateBody(rawBody);
	if (isReplyRoute(rest)) return commentReplyBody(rawBody);
	throw refusedProjectPreview();
}

function previewPostCall(row: Record<string, unknown>): AccountNativeCall {
	if (!hasOnlyKeys(row, postKeys) || typeof row.body !== 'string') throw refusedProjectPreview();
	const { pathname, rawQuery } = splitPreviewPath(row.path);
	if (rawQuery !== null) throw refusedProjectPreview();
	const { rest } = previewParts(pathname);
	return { method: 'POST', path: pathname, body: postBodyForRoute(rest, row.body) };
}

function safeServerError(parsed: unknown, valid: boolean): { error: string } {
	const code =
		valid && parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? safeText((parsed as Record<string, unknown>).error)
			: undefined;
	return { error: code ?? 'unavailable' };
}

/** @pure Allowlists scoped Hub project preview requests onto exact Apps and Comments routes. */
export function projectPreviewCall(
	input: Parameters<NativeProjectPreviewRequest>[0]
): AccountNativeCall {
	if (!input || typeof input !== 'object' || Array.isArray(input)) throw refusedProjectPreview();
	const row = input as Record<string, unknown>;
	if (row.method === 'GET') return previewGetCall(row);
	if (row.method === 'POST') return previewPostCall(row);
	throw refusedProjectPreview();
}

/** @pure Formats a validated query record as a sorted URL query string. */
export function projectPreviewQuery(query?: Record<string, string>): string {
	if (!query) return '';
	const entries = Object.entries(query).sort(([a], [b]) => a.localeCompare(b));
	return entries.length ? `?${new URLSearchParams(entries)}` : '';
}

/** @pure Parses a Hub project preview reply safely without leaking raw errors or stack traces. */
export function parseProjectPreviewResponse(
	status: number,
	text: string
): { status: number; data: unknown } {
	let parsed: unknown;
	let valid = true;
	try {
		parsed = JSON.parse(text);
	} catch {
		valid = false;
	}
	if (status >= 500) return { status, data: safeServerError(parsed, valid) };
	if (status >= 200 && status < 300) {
		if (!valid) throw failure(0, 'unreadable', 'The Harness Hub sent an unreadable answer.');
		return { status, data: parsed };
	}
	return valid
		? { status, data: parsed }
		: { status, data: { error: status === 401 ? 'unauthorized' : 'request-failed' } };
}
