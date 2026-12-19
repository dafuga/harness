// @harness-uid u_4pgfvaopdt
const leadingDependency = /^(waiting on|parked behind)\s+(?:item\s+)?([a-z0-9]{6,10})\b/i;
const evidenceSeparator = /^[:\-—–]\s*/;
const compoundTail =
	/\b(?:and|plus|before)\b|\+|\b(?:waiting on|parked behind)\s+(?:item\s+)?[a-z0-9]{6,10}\b/i;

export interface LeadingDependencyRef {
	ref: string;
	tail: string;
	parked: boolean;
}

/** The leading upstream ref of a `waiting on <id>` or `parked behind <id>` reason, with its tail. */
export function leadingDependencyRef(reason: string): LeadingDependencyRef | undefined {
	const match = leadingDependency.exec(reason.trim());
	if (!match) return undefined;
	return {
		ref: match[2].toLowerCase(),
		tail: reason.trim().slice(match[0].length),
		parked: match[1].toLowerCase().startsWith('parked')
	};
}

function evidenceTail(tail: string): boolean {
	return evidenceSeparator.test(tail.trim());
}

function standaloneTail(tail: string): boolean {
	return /^[\s.!?]*$/.test(tail);
}

/** Acceptance evidence after an evidence separator (`parked behind <id>: verify ...`), if any. */
export function dependencyEvidenceText(reason: string): string | undefined {
	const leading = leadingDependencyRef(reason);
	if (!leading || !evidenceTail(leading.tail)) return undefined;
	const text = leading.tail.trim().replace(evidenceSeparator, '').trim();
	return text ? text : undefined;
}

/**
 * The upstream a block reason alone may safely structure: a standalone or evidence-suffix ref
 * always; a plain-word tail (for example `waiting on <id> staging promotion`) only for a
 * digit-bearing ref, so prose like `waiting on another release` stays unstructured. Compound
 * tails naming extra prerequisites never derive a single-upstream wait.
 */
export function derivedDependencyRef(reason: string): string | undefined {
	const leading = leadingDependencyRef(reason);
	if (!leading) return undefined;
	if (evidenceTail(leading.tail) || standaloneTail(leading.tail)) return leading.ref;
	if (compoundTail.test(leading.tail)) return undefined;
	return /\d/.test(leading.ref) ? leading.ref : undefined;
}

/** The upstream of a stored legacy reason that may release: standalone or evidence-suffix only. */
export function legacyDependencyRef(reason: string): string | undefined {
	const leading = leadingDependencyRef(reason);
	if (!leading) return undefined;
	return evidenceTail(leading.tail) || standaloneTail(leading.tail) ? leading.ref : undefined;
}
