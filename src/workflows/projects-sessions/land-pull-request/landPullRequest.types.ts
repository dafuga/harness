export type GitExec = (args: string[], dir?: string) => Promise<string>;

export interface PullRequestInfo {
	number: number;
	title: string;
	state: 'OPEN' | 'MERGED' | 'CLOSED';
	isDraft: boolean;
	baseRefName: string;
	headRefName: string;
	headRefOid: string;
	isCrossRepository: boolean;
	mergeCommit: { oid: string } | null;
	url?: string;
}

export interface LandGitAdapter {
	resolveRepo(): Promise<string>;
	readPull(repo: string, pr: number): Promise<PullRequestInfo>;
	fetchRefs(baseBranch: string, headRefName: string, pr: number): Promise<void>;
	remoteBranchSha(branch: string): Promise<string>;
	createWorktree(commit: string): Promise<string>;
	removeWorktree(worktree: string): Promise<void>;
	isAncestor(ancestor: string, descendant: string, cwd?: string): Promise<boolean>;
	rebase(worktree: string, base: string): Promise<{ head: string; rebased: boolean }>;
	pushBranch(worktree: string, headRefName: string, expectedOid: string): Promise<void>;
	mergePull(repo: string, pr: number, head: string): Promise<void>;
}
