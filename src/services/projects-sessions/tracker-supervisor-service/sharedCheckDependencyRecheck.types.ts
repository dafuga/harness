// @harness-uid u_46eur7qage
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';

export interface SharedCheckDependencyInput {
	itemId: string;
	owner: string;
	repo: string;
	pr: number;
	head?: string | null;
	upstreamItemId?: string | null;
	upstreamPr?: number | null;
	baseBranch?: string;
	blockedBaseSha?: string | null;
	reason?: string;
}

export interface SharedCheckDependencyRecord {
	item_id: string;
	owner: string;
	repo: string;
	pr: number;
	head: string | null;
	upstream_item_id: string | null;
	upstream_pr: number | null;
	base_branch: string;
	blocked_base_sha: string | null;
	reason: string | null;
	state: 'blocked' | 'resumed' | 'held';
	last_wakeup_key: string | null;
	last_recheck_main: string | null;
	last_recheck_status: string | null;
	held_reason: string | null;
	created_at: number;
	updated_at: number;
}

export interface SharedCheckChainNode {
	itemId: string;
	pr?: number | null;
	status: string;
	blockedReason: string | null;
}

export interface SharedCheckLeafResolution {
	chain: SharedCheckChainNode[];
	leaf: SharedCheckChainNode | null;
	openLeaf: SharedCheckChainNode | null;
}

export interface UpstreamPullInspection {
	state: 'OPEN' | 'MERGED' | 'CLOSED';
	mergeCommitOid?: string | null;
	baseBranch?: string | null;
}

export interface SharedCheckMainRecheckInput {
	itemId: string;
	owner: string;
	repo: string;
	pr: number;
	head: string | null;
	baseBranch: string;
	mainSha: string;
	upstreamItemId: string | null;
	upstreamPr: number | null;
	mergeCommitOid: string | null;
}

export interface SharedCheckMainRecheckResult {
	ok: boolean;
	mainSha: string;
	reason?: string;
}

export interface SharedCheckDependencyRecheckPort {
	inspectUpstreamPull(
		repo: string,
		pr: number,
		signal?: AbortSignal
	): Promise<UpstreamPullInspection>;
	readMainHead(repo: string, baseBranch: string, signal?: AbortSignal): Promise<string | undefined>;
	recheckFreshMain(
		input: SharedCheckMainRecheckInput,
		signal?: AbortSignal
	): Promise<SharedCheckMainRecheckResult>;
	isAutoLaunchPaused?: () => boolean;
}

export interface SharedCheckRecheckOutcome {
	itemId: string;
	action: 'still-open' | 'recheck-failed' | 'resumed' | 'held' | 'deduplicated';
	leafItemId?: string | null;
	mainSha?: string;
	wakeupKey?: string;
	reason: string;
}

export interface SharedCheckBlockedItemRow extends TrackerScheduleFields {
	id: string;
	status: string;
	blocked_reason: string | null;
	kind: string | null;
	every: string | null;
	parked_until: string | number | null;
	needs_daniel: number;
	resolved: number;
	question: string | null;
	chief_review: string | null;
	auto: string | null;
	launch_target: string | null;
	computer: string | null;
}
