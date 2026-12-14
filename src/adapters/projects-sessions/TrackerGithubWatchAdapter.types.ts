// @harness-uid u_2n76neamq7
export interface TrackerGithubWatchAdapterConfig {
	/** Owning GitHub login or app/name, and the repository authorized for this transport. */
	account: string;
	repo: string;
	/** Caller supplies a repository-scoped authenticated transport. No ambient credentials. */
	request: (url: string, init: RequestInit) => Promise<Response>;
	now?: () => number;
}
