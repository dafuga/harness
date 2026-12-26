// @harness-uid u_dv4lnm54rz
import { z } from 'zod';
import type { TrackerItemClock, TrackerItemValue } from './normalizeTrackerItemFields.types';
import { trackerItemError } from './trackerItemError';
import type {
	TrackerManualPresence,
	TrackerManualPresenceDraft,
	TrackerManualPresenceStatus
} from './trackerManualPresence.types';

/** Default TTL for a manual-session presence signal (30 minutes). */
export const manualPresenceTtlMs = 30 * 60_000;
const maxManualPresenceTtlMs = 240 * 60_000;

const iso = z.iso.datetime({ offset: true }).transform((date) => new Date(date).toISOString());
const itemIdPattern = z
	.string()
	.trim()
	.regex(/^[a-z0-9]{6,10}$/i)
	.transform((id) => id.toLowerCase());
const shortText = z.string().trim().min(1).max(160);

const storedPresence = z
	.strictObject({
		item_id: itemIdPattern,
		host: shortText,
		session: shortText.optional(),
		summary: z.string().trim().min(1).max(300).optional(),
		updated_at: iso,
		expires_at: iso
	})
	.refine(({ updated_at, expires_at }) => {
		const ttl = Date.parse(expires_at) - Date.parse(updated_at);
		return ttl > 0 && ttl <= maxManualPresenceTtlMs;
	});

const presenceInput = z.strictObject({
	item_id: itemIdPattern,
	host: shortText.optional(),
	session: shortText.optional(),
	summary: z.string().trim().min(1).max(300).optional(),
	updated_at: iso.optional(),
	expires_at: iso.optional(),
	ttl_minutes: z.number().int().min(1).max(240).optional()
});

function payload(value: TrackerItemValue): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return undefined;
	}
}

export function readTrackerManualPresence(
	value: TrackerItemValue
): TrackerManualPresence | undefined {
	return storedPresence.safeParse(payload(value)).data;
}

export function buildTrackerManualPresence({
	itemId,
	host,
	now,
	ttlMs = manualPresenceTtlMs,
	session,
	summary
}: TrackerManualPresenceDraft): TrackerManualPresence {
	const clampedTtl = Math.min(Math.max(ttlMs, 60_000), maxManualPresenceTtlMs);
	const cleanSession = session?.trim().slice(0, 160);
	const cleanSummary = summary?.trim().slice(0, 300);
	return {
		item_id: itemId.trim().toLowerCase(),
		host: host.trim(),
		...(cleanSession ? { session: cleanSession } : {}),
		...(cleanSummary ? { summary: cleanSummary } : {}),
		updated_at: new Date(now).toISOString(),
		expires_at: new Date(now + clampedTtl).toISOString()
	};
}

export function normalizeTrackerManualPresence(
	value: TrackerItemValue,
	clock: TrackerItemClock
): string | null {
	if (value === null || value === '') return null;
	const parsed = presenceInput.safeParse(payload(value));
	if (!parsed.success)
		throw trackerItemError(
			'manual_presence requires item_id, host, and valid updated_at/expires_at timestamps'
		);
	const record = storedPresence.safeParse(resolvePresenceInput(parsed.data, clock));
	if (!record.success)
		throw trackerItemError(
			'manual_presence expires_at must be after updated_at and within 240 minutes'
		);
	return JSON.stringify(record.data);
}

function resolvePresenceInput(
	data: z.infer<typeof presenceInput>,
	clock: TrackerItemClock
): TrackerManualPresence {
	const updatedAt = data.updated_at ? Date.parse(data.updated_at) : clock.now;
	const ttlMs = (data.ttl_minutes ?? manualPresenceTtlMs / 60_000) * 60_000;
	const expiresAt = data.expires_at ? Date.parse(data.expires_at) : updatedAt + ttlMs;
	return {
		item_id: data.item_id,
		host: data.host ?? clock.node,
		...(data.session ? { session: data.session } : {}),
		...(data.summary ? { summary: data.summary } : {}),
		updated_at: new Date(updatedAt).toISOString(),
		expires_at: new Date(expiresAt).toISOString()
	};
}

export function trackerManualPresenceStatus(
	presence: TrackerManualPresence | undefined,
	itemId: string,
	now: number
): TrackerManualPresenceStatus {
	if (presence?.item_id !== itemId.toLowerCase()) return { state: 'none' };
	const updatedAt = Date.parse(presence.updated_at);
	const expiresAt = Date.parse(presence.expires_at);
	if (!Number.isFinite(updatedAt) || !Number.isFinite(expiresAt) || expiresAt <= updatedAt)
		return { state: 'none' };
	if (updatedAt - now >= manualPresenceTtlMs)
		return { state: 'expired', presence, updatedAt, expiresAt, skewed: true };
	return { state: now < expiresAt ? 'fresh' : 'expired', presence, updatedAt, expiresAt };
}

export function hasFreshTrackerManualPresence(
	presence: TrackerManualPresence | undefined,
	itemId: string | undefined,
	now: number
): boolean {
	return Boolean(itemId && trackerManualPresenceStatus(presence, itemId, now).state === 'fresh');
}
