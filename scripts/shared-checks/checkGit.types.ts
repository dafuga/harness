// @harness-uid u_sbz3zzk4fx
export type CheckPriority = 'urgent' | 'normal' | 'low';

export interface CheckRequest {
	id: string;
	repo: string;
	commit: string;
	base?: string;
	item?: string;
	pr?: number;
	owner?: string;
	release: boolean;
	/** Run only these release shards, so two computers can share one release. */
	parts?: string[];
	/** One ID per release shared by several computers. Each claims parts as it has room. */
	share?: string;
	exact?: boolean;
	priority: CheckPriority;
	explicitPriority?: boolean;
}

export interface CandidateTree {
	parts?: string[];
	share?: string;
	repo: string;
	base: string;
	commit: string;
	tree: string;
}
