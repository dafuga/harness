// @harness-uid u_nywaitl2nz
import { boardComputerName } from './hubHomeBoardText';
import type { BoardViewCard } from './hubHomeBoardView.types';

/** "waiting on", "waits only for" or "blocked on", unless the sentence says that wait is over. */
const phrase =
	/(?<!no longer )\b(?:wait(?:ing|s)?\s+(?:(?:only|just)\s+)?(on|for)|blocked\s+(?:on|by))\s+/i;
/** Where the thing waited on ends: a sentence, a clause, a bracket or a dash. */
const clauseEnd = /;|\.(?=\s|$)|\s\(|\s[—–-]\s|\n/;
const prefix = /^Blocked: /;
const triage = /^(?:(?:cos\s+)?triage\b[^.:]*[.:]\s*)+/i;
/** A bare Tracker item ID: six letters and digits, outside links, paths and brackets. */
const itemId = /(?<![\w/#.[-])(?=[a-z]{0,5}\d)(?=\d{0,5}[a-z])[a-z0-9]{6}(?![\w\]-]|\.\w)/g;
const notItems = new Set(['sha256', 'sha512', 'base32', 'base64', 'oauth2']);

const clause = (text: string) => text.split(clauseEnd)[0].replace(/[\s,:.]+$/, '');
const named = (text: string) => text.replace(itemId, (id) => (notItems.has(id) ? id : `[${id}]`));

/** @pure The reason without the word the Mac puts in front of a blocked item's own reason. */
export function waitingReason(now: string | null): string | null {
	return now?.replace(prefix, '') || null;
}

/** The thing a waiting phrase names, as "Waiting on …" or "Waiting for …". */
function namedWait(reason: string): string | null {
	const found = phrase.exec(reason);
	if (!found) return null;
	const thing = clause(reason.slice(found.index + found[0].length));
	return thing ? `Waiting ${found[1]?.toLowerCase() ?? 'on'} ${named(thing)}` : null;
}

/** The first sentence of a reason without such a phrase. */
function firstSentence(now: string): string {
	const reason = now.replace(prefix, '');
	return `Waiting: ${named(clause(reason.replace(triage, '')) || reason)}`;
}

/** @pure What a Waiting card waits on, in one plain line. */
export function waitingLine(card: BoardViewCard): string {
	const { state, computer, now } = card.row;
	if (state === 'offline')
		return `Waiting on ${boardComputerName(computer) ?? 'its computer'} to come back online`;
	const reason = waitingReason(now);
	const wait = reason && namedWait(reason);
	if (wait) return wait;
	/** Without that prefix the text may be a progress note, which is not a reason. */
	return now && prefix.test(now) ? firstSentence(now) : 'Waiting: no reason recorded';
}
