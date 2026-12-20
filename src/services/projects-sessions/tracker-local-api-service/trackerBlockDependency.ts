// @harness-uid u_g7kdpz7bel
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const standaloneDependency = /^waiting on (?:item )?([a-z0-9]{6,10})[.!]?$/i;
const waitingPrefix = /^waiting on\b/i;
const leadingCandidate = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;
const tokenPattern = /\b([a-z0-9]{6,10})\b/gi;
const crockfordIdWithDigit = /^(?=.*\d)[0-9a-hjkmnp-tv-z]{6,10}$/i;

/**
 * Surface malformed `waiting on ...` dependency reasons at block time without rewriting the
 * stored reason or guessing whether extra prerequisites are satisfied.
 */
export function trackerBlockDependencyWarning(
	store: TrackerPersistenceService,
	rawReason: string | number | boolean | null | undefined
): string | undefined {
	if (typeof rawReason !== 'string') return undefined;
	const reason = rawReason.trim();
	if (!waitingPrefix.test(reason) || standaloneDependency.test(reason)) return undefined;
	const ref = referencedItemId(store, reason);
	if (!ref) return undefined;
	return (
		`dependency block will not auto-release because "${reason}" has extra text beyond "waiting on <item-id>". ` +
		`For one prerequisite, block with "waiting on ${ref}" and put PR, check, log and next action in --note; ` +
		`If it waits for approval of ${ref}, add --on ${ref} --approval; ` +
		'otherwise manual follow-up is required.'
	);
}

function referencedItemId(store: TrackerPersistenceService, reason: string): string | undefined {
	const leading = leadingCandidate.exec(reason)?.[1];
	if (leading) {
		const matched = matchingItemId(store, leading);
		if (matched) return matched;
		if (crockfordIdWithDigit.test(leading)) return leading.toLowerCase();
	}
	const tail = reason.slice('waiting on'.length);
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
