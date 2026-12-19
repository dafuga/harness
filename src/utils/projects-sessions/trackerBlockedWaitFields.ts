// @harness-uid u_4pgfvaopdt
import type { TrackerItemInput, TrackerItemValue } from './normalizeTrackerItemFields.types';
import type { TrackerItemSnapshot } from './planTrackerItemMutation.types';
import { normalizeBlockedGates, parseBlockedGates } from './normalizeBlockedGates';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';

export function clearedBlockedWait(item: TrackerItemSnapshot) {
	return {
		blocked_on: null,
		blocked_owner: null,
		blocked_recheck_at: null,
		...(item.blocked_gates && { blocked_gates: null }),
		...(Number(item.blocked_parked ?? 0) === 1 && { blocked_parked: 0 })
	};
}

/**
 * Structured dependency wait from a block body: `--on` upstream item, `--owner` designated owner,
 * `--recheck` checkpoint, `--gate` later gates, and `--park` explicit hold. Re-pointing or parking
 * preserves existing structured wait fields unless overridden; a plain re-block clears them and
 * never infers dependencies from prose.
 */
export function blockedWaitFields(item: TrackerItemSnapshot, body: TrackerItemInput) {
	const prior = item.status === 'blocked' ? item : undefined;
	const { on, structured, parkInput, hasGates } = waitIntent(prior, body);
	const owner = resolveOwner(on, prior, body);
	const recheck = resolveRecheck(on, prior, body);
	const rawGates = hasGates ? (body.blocked_gates ?? body.gates) : prior?.blocked_gates;
	return {
		blocked_on: on,
		blocked_owner: on && owner ? owner.slice(0, 200) : null,
		blocked_recheck_at: on && recheck ? recheck : null,
		blocked_gates: resolveGates(on, rawGates, structured),
		blocked_parked: resolveParked(structured, parkInput, prior)
	};
}

function waitIntent(prior: TrackerItemSnapshot | undefined, body: TrackerItemInput) {
	const explicitOn = blockedOnFrom(body);
	const hasGates = body.blocked_gates !== undefined || body.gates !== undefined;
	const parkInput = parkFlagFrom(body);
	const structured = Boolean(explicitOn) || hasGates || parkInput === true;
	const on = explicitOn ?? (structured ? priorOn(prior) : null);
	return { on, structured, parkInput, hasGates };
}

function resolveParked(
	structured: boolean,
	parkInput: boolean | undefined,
	prior: TrackerItemSnapshot | undefined
): number {
	if (!structured) return 0;
	const parked = parkInput ?? Boolean(Number(prior?.blocked_parked ?? 0));
	return parked ? 1 : 0;
}

function parkFlagFrom(body: TrackerItemInput): boolean | undefined {
	if (body.blocked_parked === undefined && body.park === undefined) return undefined;
	return Boolean(body.blocked_parked ?? body.park);
}

function priorOn(prior: TrackerItemSnapshot | undefined): string | null {
	const ref = prior?.blocked_on?.trim().toLowerCase() ?? '';
	return ref.length > 0 ? ref : null;
}

function resolveOwner(
	on: string | null,
	prior: TrackerItemSnapshot | undefined,
	body: TrackerItemInput
): string {
	const explicit = String(trackerItemValueOr(body.blocked_owner ?? body.owner, '')).trim();
	if (explicit) return explicit;
	if (!on) return '';
	return prior?.blocked_owner?.trim() ?? prior?.owner?.trim() ?? '';
}

function resolveRecheck(
	on: string | null,
	prior: TrackerItemSnapshot | undefined,
	body: TrackerItemInput
): string {
	const explicit = blockedRecheckFrom(body);
	if (explicit) return explicit;
	return on ? (prior?.blocked_recheck_at?.trim() ?? '') : '';
}

function resolveGates(
	on: string | null,
	raw: TrackerItemValue | undefined,
	structured: boolean
): string | null {
	if (!structured || raw == null) return null;
	const normalized = normalizeBlockedGates(raw);
	if (!normalized) return null;
	const filtered = parseBlockedGates(normalized).filter((ref) => ref !== on);
	return filtered.length ? JSON.stringify(filtered) : null;
}

function blockedOnFrom(body: TrackerItemInput): string | null {
	const on = String(trackerItemValueOr(body.blocked_on ?? body.on, ''))
		.trim()
		.toLowerCase();
	if (on && !/^[a-z0-9]{6,10}$/.test(on))
		throw trackerItemError('--on must be an item id or prefix: 6 to 10 letters or digits');
	return on.length > 0 ? on : null;
}

function blockedRecheckFrom(body: TrackerItemInput): string {
	const recheck = String(trackerItemValueOr(body.blocked_recheck_at ?? body.recheck, '')).trim();
	if (recheck && Number.isNaN(Date.parse(recheck)))
		throw trackerItemError('--recheck must be a date and time, like 2026-12-19T15:00:00Z');
	return recheck;
}
