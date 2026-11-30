// @harness-uid u_b4uzqkb2i6
export interface ModuleTaskWorkerOptions {
	allowTaskChecks?: boolean;
	/** Remove the detached task worktree after a successful review checkpoint is committed. */
	pruneWorktree?: boolean;
}

/** Whatever a provider runner threw; only a structured quota rejection is acted on. */
export type ProviderRejection = Error | { quotaRejected?: boolean; quotaResetsAt?: number } | null;
