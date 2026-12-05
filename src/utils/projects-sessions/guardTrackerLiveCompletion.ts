// @harness-uid u_apxmy45oal
import { trackerItemError } from './trackerItemError';

const liveTitle = /\bverify\s+([^:;!?|\n]{1,100}?)\s+live\b/gi;
const declaredChecks = /^\s*(?:[-*]\s+)?live checks required:\s*(.+)$/i;
const legacyChiefProof = /^CoS\b.*?\blive proof for [^:]+:\s*([^:;]+?)\s+in\b/i;
const proofEntry = /^\s*live proof:\s*(.+)$/i;

/** Require a recorded observation for every named live check before journaling completion. */
export function guardTrackerLiveCompletion(titles: readonly unknown[], notes: readonly unknown[]) {
	const required = new Map<string, string>();
	for (const title of titles) {
		if (typeof title !== 'string') continue;
		for (const [, targets] of title.matchAll(liveTitle)) addTargets(required, targets);
	}
	const observations = new Map<string, boolean>();
	for (const note of notes) {
		if (typeof note === 'string') readLiveNote(note, required, observations);
	}
	const missing = [...required].filter(([key]) => !observations.get(key)).map(([, site]) => site);
	if (missing.length)
		throw trackerItemError(
			`Missing live proof for ${missing.join(', ')}. Record an observed Live proof entry for each target before closing.`,
			409
		);
}

function readLiveNote(
	note: string,
	required: Map<string, string>,
	observations: Map<string, boolean>
) {
	for (const line of note.split(/\r?\n/)) {
		const targets = (declaredChecks.exec(line) ?? legacyChiefProof.exec(line))?.[1];
		if (targets) addTargets(required, targets);
		const proof = proofEntry.exec(line)?.[1];
		if (proof) readObservation(observations, proof);
	}
}

function addTargets(required: Map<string, string>, targets: string) {
	for (const target of targets.split(/\s*(?:\+|,|\band\b)\s*/i)) {
		const site = target.trim();
		if (site) required.set(site.toLowerCase(), site);
	}
}

function readObservation(observations: Map<string, boolean>, proof: string) {
	const [site, result, computer, build, observation, evidence, ...rest] = proof
		.split('|')
		.map((part) => part.trim());
	const hasEvidence = Boolean(
		evidence && /^(?:https:\/\/[^/\s]+\/\S+|\/[^/\s].*)$/i.test(evidence)
	);
	observations.set(
		site.toLowerCase(),
		Boolean(
			result?.toLowerCase() === 'observed' &&
			computer &&
			build &&
			observation &&
			hasEvidence &&
			!rest.length
		)
	);
}
