// @harness-uid u_djg3cju4tr
import { failure } from './capacitorAccountCodec';

const hostLabelRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ipv6HostRe = /^\[[0-9a-f:]+\]$/i;
const safeCodeRe = /^[A-Za-z0-9._:-]+$/;
const catalogFileRe = /^catalog\/[a-z0-9-]{1,100}\.png$/;
const controlChars = /[\p{Cc}]/u;
const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();
const maxBodyBytes = 65_536;

export const refusedPreview = () =>
	failure(400, 'request-refused', 'This project preview request is not allowed.');
export const isPreviewObj = (v: unknown): v is Record<string, unknown> =>
	v !== null && typeof v === 'object' && !Array.isArray(v);
export const onlyPreviewKeys = (row: Record<string, unknown>, allowed: readonly string[]) =>
	Object.keys(row).every((k) => !forbiddenKeys.has(k) && allowed.includes(k));
export const isSafePreviewSegment = (value: string, pattern: RegExp) =>
	pattern.test(value) && !value.includes('..');
export const isHarnessCatalogRoute = (slug: string, route: string) =>
	slug === 'harness' && (route === 'catalog' || catalogFileRe.test(route));

export function textField(row: Record<string, unknown>, key: string, max: number, min = 1): string {
	const raw = row[key];
	if (typeof raw !== 'string') throw refusedPreview();
	const trimmed = raw.trim();
	if (trimmed.length < min || trimmed.length > max || controlChars.test(trimmed))
		throw refusedPreview();
	return trimmed;
}

export function optionalFields(
	row: Record<string, unknown>,
	specs: readonly [string, number, number][]
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [key, min, max] of specs) {
		if (row[key] !== undefined) out[key] = textField(row, key, max, min);
	}
	return out;
}

export function parsePreviewBody(raw: string, allowed: readonly string[]): Record<string, unknown> {
	const bytes = encoder.encode(raw).byteLength;
	if (bytes < 1 || bytes > maxBodyBytes) throw refusedPreview();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw refusedPreview();
	}
	if (!isPreviewObj(parsed) || !onlyPreviewKeys(parsed, allowed)) throw refusedPreview();
	return parsed;
}

export function normalizePreviewHost(raw: string, maxLength: number): string {
	if (raw.length > maxLength || controlChars.test(raw)) throw refusedPreview();
	const lower = raw.trim().toLowerCase();
	const ok =
		ipv6HostRe.test(lower) ||
		(lower.length > 0 && lower.length <= 253 && lower.split('.').every((l) => hostLabelRe.test(l)));
	if (!ok) throw refusedPreview();
	return lower;
}

export function normalizeOptionalPreviewHost(raw: unknown): string | undefined {
	if (raw === undefined) return undefined;
	if (typeof raw !== 'string') throw refusedPreview();
	const trimmed = raw.trim();
	return trimmed === '' ? '' : normalizePreviewHost(trimmed, 160);
}

/** Returns a validated lowercase hostname from a trusted Hub status/origin, or undefined. */
export function readPreviewHost(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const trimmed = raw.trim();
	if (!trimmed) return undefined;
	try {
		return normalizePreviewHost(trimmed, 253);
	} catch {
		return undefined;
	}
}

/** Extracts a validated lowercase hostname from a trusted origin URL, or undefined. */
export function previewHostFromOrigin(origin: string | undefined): string | undefined {
	if (!origin) return undefined;
	try {
		return readPreviewHost(new URL(origin).hostname);
	} catch {
		return undefined;
	}
}

/** Strips arbitrary 5xx JSON payloads down to a safe short error code or `unavailable`. */
export function sanitizeServerError(parsed: unknown): { error: string } {
	if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
		const raw = (parsed as Record<string, unknown>).error;
		if (typeof raw === 'string') {
			const trimmed = raw.trim();
			if (trimmed && trimmed.length <= 80 && safeCodeRe.test(trimmed)) return { error: trimmed };
		}
	}
	return { error: 'unavailable' };
}
