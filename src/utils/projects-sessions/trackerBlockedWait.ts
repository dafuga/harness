// @harness-uid u_4pgfvaopdt
import type {
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from './planTrackerItemMutation.types';
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';
import { trackerIsoTime } from './normalizeTrackerDue';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';
import type { TrackerBlockedWait } from './trackerBlockedWait.types';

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
	return {
		blocked_on: on,
		blocked_owner: owner ? owner.slice(0, 200) : null,
		blocked_recheck_at: recheck || null,
		blocked_approval: on && body.approval ? trackerIsoTime(now) : null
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

const artifact = /\b(?:artifacts?|inputs?|exports?|bindings?|prerequisites?)\b/i;
const missing =
	/\b(?:missing|waiting (?:for|on)|awaiting|unavailable|absent|not (?:yet )?(?:ready|available|provided|present|received|found))\b/i;

/** Keep ordinary dependency and approval waits on their existing release paths. */
export function requiresArtifactReceipt(reason?: string | null): boolean {
	return Boolean(reason && missing.test(reason) && artifact.test(reason));
}

export const artifactHandoff =
	'For missing artifacts, use tracker block <id> --on <item> --owner <owner> --recheck <time>. After completion, verify the artifact and use tracker unblock <id> --note "artifact receipt: <evidence>". For an exception use --note "override: <rationale>".';

export function guardArtifactRetry(
	item: TrackerItemSnapshot,
	note: unknown,
	context: TrackerItemMutationContext
): void {
	const proof = typeof note === 'string' && /^(artifact receipt|override):\s*\S/i.exec(note.trim());
	if (
		!proof ||
		!item.blocked_on ||
		!item.blocked_owner?.trim() ||
		!Number.isFinite(Date.parse(item.blocked_recheck_at ?? ''))
	)
		throw trackerItemError(artifactHandoff, 409);
	const held =
		Number(item.schedule_never) === 1 ||
		Number(item.schedule_off) === 1 ||
		Date.parse(item.parked_until ?? '') > context.now ||
		item.chief_review ||
		(item.needs_daniel && !item.resolved);
	if (held || !context.canResumeArtifactWait?.(item, proof[1].toLowerCase() === 'override'))
		throw trackerItemError(
			'Artifact retry held: check the prerequisite, approvals, schedule and active runs.',
			409
		);
}
