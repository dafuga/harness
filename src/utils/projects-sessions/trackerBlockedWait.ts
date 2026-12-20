// @harness-uid u_4pgfvaopdt
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';
import { trackerIsoTime } from './normalizeTrackerDue';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';

interface TrackerBlockedWait {
	blocked_on: string | null;
	blocked_owner: string | null;
	blocked_recheck_at: string | null;
	blocked_approval: string | null;
}

export const clearedTrackerWait = {
	blocked_on: null,
	blocked_owner: null,
	blocked_recheck_at: null,
	blocked_approval: null
};

/**
 * Structured dependency wait from a block body: `--on`/`blocked_on` upstream item, `--owner`/
 * `blocked_owner` designated owner, `--recheck`/`blocked_recheck_at` checkpoint. `--approval`
 * waits for a decision recorded on the upstream after this moment, not for it to finish. A plain
 * re-block clears any earlier wait, so a superseded upstream can no longer release the item.
 */
export function trackerBlockedWaitFields(body: TrackerItemInput, now: number): TrackerBlockedWait {
	const on = blockedOnFrom(body);
	const owner = String(trackerItemValueOr(body.blocked_owner ?? body.owner, '')).trim();
	const recheck = blockedRecheckFrom(body);
	if (body.approval && !on)
		throw trackerItemError('--approval needs --on <item-id>, the item that will be approved');
	if (!on) return clearedTrackerWait;
	return {
		blocked_on: on,
		blocked_owner: owner ? owner.slice(0, 200) : null,
		blocked_recheck_at: recheck || null,
		blocked_approval: body.approval ? trackerIsoTime(now) : null
	};
}

/** The reason stored when a structured wait gives none. */
export function trackerBlockedWaitReason(wait: TrackerBlockedWait): string {
	if (!wait.blocked_on) return '';
	return `waiting ${wait.blocked_approval ? 'for approval of' : 'on'} ${wait.blocked_on}`;
}

function blockedOnFrom(body: TrackerItemInput): string | null {
	const on = String(trackerItemValueOr(body.blocked_on ?? body.on, ''))
		.trim()
		.toLowerCase();
	if (on && !/^[a-z0-9]{6,10}$/.test(on))
		throw trackerItemError('--on must be an item id or prefix: 6 to 10 letters or digits');
	return on || null;
}

function blockedRecheckFrom(body: TrackerItemInput): string {
	const recheck = String(trackerItemValueOr(body.blocked_recheck_at ?? body.recheck, '')).trim();
	if (recheck && Number.isNaN(Date.parse(recheck)))
		throw trackerItemError('--recheck must be a date and time, like 2026-12-19T15:00:00Z');
	return recheck;
}
