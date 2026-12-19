// @harness-uid u_g7kdpz7bel
import {
	appendDefaultBranchBlockerNote,
	createOwnedDefaultBranchBlocker,
	requireEscalationText,
	resolveEscalationOwner,
	resolveOptionalEscalationItem
} from './trackerDefaultBranchBlocker';
import {
	clearDefaultBranchFailureAlert,
	evaluateDefaultBranchResume,
	readDefaultBranchEscalations,
	recordDefaultBranchFailureAlert,
	writeDefaultBranchEscalations
} from './trackerDefaultBranchResume';
import type {
	DefaultBranchEscalationInput,
	DefaultBranchEscalationRecord,
	DefaultBranchEscalationResult,
	DefaultBranchFailureDeps,
	DefaultBranchFixProofInput,
	DefaultBranchFixProofResult,
	DefaultBranchResumeEvaluation
} from './trackerDefaultBranchFailure.types';

export { readDefaultBranchEscalations } from './trackerDefaultBranchResume';
export { trackerDefaultBranchEndpoint } from './trackerDefaultBranchBlocker';

/**
 * Escalate a confirmed default-branch check failure with one deduped owned blocker and CoS alert.
 * Repeated failures on the same (repo, base, checkId) reuse the same blocker and alert.
 */
export function escalateDefaultBranchCheckFailure(
	deps: DefaultBranchFailureDeps,
	input: DefaultBranchEscalationInput
): DefaultBranchEscalationResult {
	const now = input.confirmedAt ?? deps.now?.() ?? Date.now();
	const repo = requireEscalationText(input.repo, 'repo');
	const checkId = requireEscalationText(input.checkId, 'checkId');
	const base = requireEscalationText(input.base, 'base');
	const requestId = requireEscalationText(input.requestId, 'requestId');
	const key = `${repo.toLowerCase()}\0${base}\0${checkId}`;
	const all = readDefaultBranchEscalations(deps);
	const existing = all[key];
	const resolvedItem = resolveOptionalEscalationItem(deps, input.itemId);
	if (existing?.status === 'open') {
		return linkExistingEscalation(deps, all, existing, {
			itemId: resolvedItem?.id,
			pr: input.pr,
			requestId,
			now
		});
	}
	return createNewEscalation(deps, all, {
		key,
		repo,
		checkId,
		base,
		baseTree: input.baseTree,
		requestId,
		pr: input.pr,
		log: input.log,
		owner: resolveEscalationOwner(input.owner, resolvedItem?.owner),
		itemId: resolvedItem?.id,
		now
	});
}

/**
 * Process passing check results. Unrelated checks or cached passes on the broken base keep the
 * escalation open; proof of a fix on a default-branch revision resolves it and evaluates resume-once.
 */
export function recordDefaultBranchFixProof(
	deps: DefaultBranchFailureDeps,
	input: DefaultBranchFixProofInput
): DefaultBranchFixProofResult {
	const now = deps.now?.() ?? Date.now();
	const repo = requireEscalationText(input.repo, 'repo');
	const base = requireEscalationText(input.base, 'base');
	const requestId = requireEscalationText(input.requestId, 'requestId');
	const all = readDefaultBranchEscalations(deps);
	const resolvedKeys: string[] = [];
	const evaluations: DefaultBranchResumeEvaluation[] = [];
	let changed = false;

	for (const record of Object.values(all)) {
		if (record.repo.toLowerCase() !== repo.toLowerCase()) continue;
		const matching = input.checks.find((check) => check.id === record.checkId);
		if (!matching) continue;
		if (record.status === 'open') {
			const proof = { base, source: matching.source, blockerDoneId: input.blockerDoneId };
			if (!isGenuineFixProof(record, proof)) continue;
			record.status = 'fixed';
			record.fixedProof = { base, requestId, provenAt: now };
			clearDefaultBranchFailureAlert(deps, record.key);
			resolvedKeys.push(record.key);
			changed = true;
		}
		for (const affected of Object.values(record.affectedItems)) {
			evaluations.push(evaluateDefaultBranchResume(deps, record, affected, now));
			changed = true;
		}
	}
	if (changed) writeDefaultBranchEscalations(deps, all);
	return { resolvedKeys, evaluations };
}

/** Re-evaluate held items for already-fixed default-branch escalations (once holds/approvals clear). */
export function recheckDefaultBranchResumes(
	deps: DefaultBranchFailureDeps
): DefaultBranchResumeEvaluation[] {
	const now = deps.now?.() ?? Date.now();
	const all = readDefaultBranchEscalations(deps);
	const evaluations: DefaultBranchResumeEvaluation[] = [];
	let changed = false;
	for (const record of Object.values(all)) {
		if (record.status !== 'fixed') continue;
		for (const affected of Object.values(record.affectedItems)) {
			if (affected.resumeSurfacedAt !== undefined) continue;
			evaluations.push(evaluateDefaultBranchResume(deps, record, affected, now));
			changed = true;
		}
	}
	if (changed) writeDefaultBranchEscalations(deps, all);
	return evaluations;
}

function createNewEscalation(
	deps: DefaultBranchFailureDeps,
	all: Record<string, DefaultBranchEscalationRecord>,
	info: {
		key: string;
		repo: string;
		checkId: string;
		base: string;
		baseTree?: string;
		requestId: string;
		pr?: number;
		log?: string;
		owner: string;
		itemId?: string;
		now: number;
	}
): DefaultBranchEscalationResult {
	const blockerId = createOwnedDefaultBranchBlocker(deps, info);
	const record: DefaultBranchEscalationRecord = {
		key: info.key,
		repo: info.repo,
		base: info.base,
		baseTree: info.baseTree,
		checkId: info.checkId,
		blockerId,
		owner: info.owner,
		status: 'open',
		firstRequestId: info.requestId,
		firstDetectedAt: info.now,
		affectedItems: {}
	};
	if (info.itemId) {
		record.affectedItems[info.itemId] = {
			itemId: info.itemId,
			pr: info.pr,
			requestId: info.requestId,
			linkedAt: info.now
		};
		appendDefaultBranchBlockerNote(deps, info.itemId, record);
	}
	all[info.key] = record;
	writeDefaultBranchEscalations(deps, all);
	recordDefaultBranchFailureAlert(deps, record, {
		itemId: info.itemId ?? blockerId,
		pr: info.pr,
		requestId: info.requestId,
		now: info.now
	});
	return { escalation: record, blockerId, deduped: false, alerted: true };
}

function linkExistingEscalation(
	deps: DefaultBranchFailureDeps,
	all: Record<string, DefaultBranchEscalationRecord>,
	record: DefaultBranchEscalationRecord,
	ctx: { itemId?: string; pr?: number; requestId: string; now: number }
): DefaultBranchEscalationResult {
	if (ctx.itemId && !record.affectedItems[ctx.itemId]) {
		record.affectedItems[ctx.itemId] = {
			itemId: ctx.itemId,
			pr: ctx.pr,
			requestId: ctx.requestId,
			linkedAt: ctx.now
		};
		appendDefaultBranchBlockerNote(deps, ctx.itemId, record);
		writeDefaultBranchEscalations(deps, all);
	}
	return { escalation: record, blockerId: record.blockerId, deduped: true, alerted: false };
}

function isGenuineFixProof(
	record: DefaultBranchEscalationRecord,
	proof: { base: string; source: string; blockerDoneId?: string }
): boolean {
	if (proof.base !== record.base) return true;
	return proof.blockerDoneId === record.blockerId && proof.source === 'executed';
}
