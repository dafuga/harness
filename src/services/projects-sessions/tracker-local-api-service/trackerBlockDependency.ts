// @harness-uid u_g7kdpz7bel
import {
	derivedDependencyRef,
	leadingDependencyRef
} from '../../../utils/projects-sessions/trackerDependencyReason';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const waitingPrefix = /^waiting on\b/i;
const parkedPrefix = /^parked behind\b/i;
const tokenPattern = /\b([a-z0-9]{6,10})\b/gi;
const crockfordIdWithDigit = /^(?=.*\d)[0-9a-hjkmnp-tv-z]{6,10}$/i;

/**
 * Surface malformed `waiting on ...` / `parked behind ...` dependency reasons at block time
 * without rewriting the stored reason or guessing whether extra prerequisites are satisfied.
 * Reasons that derive a structured wait (standalone, evidence suffix, or a digit-bearing
 * plain-word tail) need no warning: they are monitored and release with their upstream.
 */
export function trackerBlockDependencyWarning(
	store: TrackerPersistenceService,
	rawReason: string | number | boolean | null | undefined
): string | undefined {
	if (typeof rawReason !== 'string') return undefined;
	const reason = rawReason.trim();
	const parked = parkedPrefix.test(reason);
	if (!parked && !waitingPrefix.test(reason)) return undefined;
	if (derivedDependencyRef(reason)) return undefined;
	const ref = referencedItemId(store, reason);
	if (!ref) return undefined;
	if (parked)
		return (
			`dependency block will not auto-release because "${reason}" has extra text beyond "parked behind <item-id>". ` +
			`For one prerequisite, block with "parked behind ${ref}" --on ${ref} --owner "<name>" --recheck <ISO time> ` +
			'and put PR, check, log and next action in --note; otherwise manual follow-up is required.'
		);
	return (
		`dependency block will not auto-release because "${reason}" has extra text beyond "waiting on <item-id>". ` +
		`For one prerequisite, block with "waiting on ${ref}" and put PR, check, log and next action in --note; ` +
		'otherwise manual follow-up is required.'
	);
}

function referencedItemId(store: TrackerPersistenceService, reason: string): string | undefined {
	const leading = leadingDependencyRef(reason);
	if (leading) {
		const matched = matchingItemId(store, leading.ref);
		if (matched) return matched;
		if (crockfordIdWithDigit.test(leading.ref)) return leading.ref;
	}
	const tail = leading
		? reason.slice(reason.toLowerCase().indexOf(leading.ref) + leading.ref.length)
		: reason;
	for (const match of tail.matchAll(tokenPattern)) {
		const matched = matchingItemId(store, match[1]);
		if (matched) return matched;
	}
	return undefined;
}

function matchingItemId(store: TrackerPersistenceService, token: string): string | undefined {
	const ref = token.toLowerCase();
	const row = store.database
		.prepare(
			`SELECT id FROM items WHERE deleted = 0 AND title IS NOT NULL
			AND id LIKE ? || '%' ORDER BY (id = ?) DESC LIMIT 1`
		)
		.get(ref, ref) as { id: string } | undefined;
	return row?.id;
}
