// @harness-uid u_7kti2rkrlq
/** One external command openFactoryPr ran (git push or gh pr create). */
export interface FactoryPrCall {
	command: 'git' | 'gh';
	args: string[];
}

/** Runs `git push` and `gh pr create`; the fake one records calls (--mock, tests). */
export interface FactoryPrRunner {
	kind: 'shell' | 'fake';
	calls: FactoryPrCall[];
	run(root: string, call: FactoryPrCall): Promise<string>;
}

export interface FactoryPrInput {
	root: string;
	/** Repository-relative files; the branch commit holds only these changes. */
	files: string[];
	branch: string;
	title: string;
	body: string;
	runner: FactoryPrRunner;
	/** Print the PR it would open; commit, push and open nothing. */
	mock?: boolean;
	remote?: string;
	base?: string;
}

export interface FactoryPrResult {
	opened: boolean;
	branch: string;
	title: string;
	body: string;
	files: string[];
	commit?: string;
	url?: string;
}
