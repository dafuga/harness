// @harness-uid u_g7kdpz7bel
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export interface DefaultBranchEscalationInput {
	repo: string;
	checkId: string;
	base: string;
	baseTree?: string;
	requestId: string;
	itemId?: string;
	pr?: number;
	owner?: string;
	log?: string;
	confirmedAt?: number;
}

export interface DefaultBranchAffectedItem {
	itemId: string;
	pr?: number;
	requestId: string;
	linkedAt: number;
	resumeSurfacedAt?: number;
	resumeProofBase?: string;
	lastHoldReason?: string;
}

export interface DefaultBranchFixProof {
	base: string;
	requestId: string;
	provenAt: number;
}

export interface DefaultBranchEscalationRecord {
	key: string;
	repo: string;
	base: string;
	baseTree?: string;
	checkId: string;
	blockerId: string;
	owner: string;
	status: 'open' | 'fixed';
	firstRequestId: string;
	firstDetectedAt: number;
	affectedItems: Record<string, DefaultBranchAffectedItem>;
	fixedProof?: DefaultBranchFixProof;
}

export interface DefaultBranchFixProofInput {
	repo: string;
	base: string;
	requestId: string;
	checks: Array<{ id: string; source: 'executed' | 'local-cache' | 'shared-cache' | 'github-ci' }>;
	blockerDoneId?: string;
}

export interface DefaultBranchEscalationResult {
	escalation: DefaultBranchEscalationRecord;
	blockerId: string;
	deduped: boolean;
	alerted: boolean;
}

export interface DefaultBranchResumeEvaluation {
	itemId: string;
	blockerId: string;
	checkId: string;
	status: 'surfaced' | 'already-surfaced' | 'held';
	reason?: string;
}

export interface DefaultBranchFixProofResult {
	resolvedKeys: string[];
	evaluations: DefaultBranchResumeEvaluation[];
}

export interface DefaultBranchFailureDeps {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	runs?: TrackerRunReadRepository;
	now?: () => number;
	timeZone?: string;
}

export interface OwnedBlockerInput {
	checkId: string;
	base: string;
	requestId: string;
	pr?: number;
	owner: string;
	log?: string;
	now: number;
}
