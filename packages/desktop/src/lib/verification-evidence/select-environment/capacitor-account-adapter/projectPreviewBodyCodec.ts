// @harness-uid u_djg3cju4tr
import { failure } from './capacitorAccountCodec';

const bodyMaxBytes = 65_536;
const hostLabelRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ipv6HostRe = /^\[[0-9a-f:]+\]$/i;
const buildOpenKeys = ['expectedRevision', 'idempotencyKey'] as const;
const createKeys = [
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
] as const;
const replyKeys = ['body', 'expectedRevision', 'host', 'idempotencyKey'] as const;
const refused = () =>
	failure(400, 'request-refused', 'This project preview request is not allowed.');

/** @pure Validates a plain hostname or bracketed IPv6 literal with no scheme or path. */
export function isValidHostname(host: string): boolean {
	if (ipv6HostRe.test(host)) return true;
	return host.length > 0 && host.length <= 253 && host.split('.').every((l) => hostLabelRe.test(l));
}

/** @pure Returns a safe error code string when present and short without control characters. */
export function safeText(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed && trimmed.length <= 80 && /^[A-Za-z0-9._:-]+$/.test(trimmed)
		? trimmed
		: undefined;
}

function parseBodyObject(raw: string, allowed: readonly string[]): Record<string, unknown> {
	const bytes = new TextEncoder().encode(raw).byteLength;
	if (!bytes || bytes > bodyMaxBytes) throw refused();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw refused();
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw refused();
	const row = parsed as Record<string, unknown>;
	if (!Object.keys(row).every((key) => allowed.includes(key))) throw refused();
	return row;
}

function requiredText(row: Record<string, unknown>, key: string, max: number): string {
	const value = row[key];
	if (typeof value !== 'string') throw refused();
	const trimmed = value.trim();
	if (!trimmed || trimmed.length > max) throw refused();
	return trimmed;
}

function optionalText(
	row: Record<string, unknown>,
	key: string,
	limits: { min?: number; max: number }
): string | undefined {
	const value = row[key];
	if (value === undefined) return undefined;
	if (typeof value !== 'string') throw refused();
	const trimmed = value.trim();
	const min = limits.min ?? 0;
	if (trimmed.length < min || trimmed.length > limits.max) throw refused();
	return trimmed;
}

function optionalHost(row: Record<string, unknown>): string | undefined {
	const host = optionalText(row, 'host', { max: 160 });
	if (host === undefined || host === '') return host;
	const lower = host.toLowerCase();
	if (!isValidHostname(lower)) throw refused();
	return lower;
}

/** @pure Validates and normalizes POST /apps/builds/:version/open bodies. */
export function buildOpenBody(raw: string): Record<string, unknown> {
	const row = parseBodyObject(raw, buildOpenKeys);
	const expectedRevision = requiredText(row, 'expectedRevision', 64);
	const idempotencyKey = optionalText(row, 'idempotencyKey', { min: 8, max: 128 });
	return {
		expectedRevision,
		...(idempotencyKey !== undefined ? { idempotencyKey } : {})
	};
}

/** @pure Validates and normalizes POST /comments bodies matching CommentsServerFactory guards. */
export function commentCreateBody(raw: string): Record<string, unknown> {
	const row = parseBodyObject(raw, createKeys);
	const title = optionalText(row, 'title', { max: 160 });
	const host = optionalHost(row);
	const idempotencyKey = optionalText(row, 'idempotencyKey', { min: 8, max: 128 });
	const compareVersion = optionalText(row, 'compareVersion', { min: 1, max: 80 });
	if (row.sendToSession !== undefined && typeof row.sendToSession !== 'boolean') throw refused();
	return {
		commentId: requiredText(row, 'commentId', 120),
		partId: requiredText(row, 'partId', 120),
		pageId: requiredText(row, 'pageId', 120),
		versionId: requiredText(row, 'versionId', 64),
		body: requiredText(row, 'body', 4000),
		expectedRevision: requiredText(row, 'expectedRevision', 64),
		...(title !== undefined ? { title } : {}),
		...(host !== undefined ? { host } : {}),
		...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
		...(row.sendToSession !== undefined ? { sendToSession: row.sendToSession } : {}),
		...(compareVersion !== undefined ? { compareVersion } : {})
	};
}

/** @pure Validates and normalizes POST /comments/:id/reply bodies matching CommentsServerFactory guards. */
export function commentReplyBody(raw: string): Record<string, unknown> {
	const row = parseBodyObject(raw, replyKeys);
	const host = optionalHost(row);
	const idempotencyKey = optionalText(row, 'idempotencyKey', { min: 8, max: 128 });
	return {
		body: requiredText(row, 'body', 4000),
		expectedRevision: requiredText(row, 'expectedRevision', 64),
		...(host !== undefined ? { host } : {}),
		...(idempotencyKey !== undefined ? { idempotencyKey } : {})
	};
}
