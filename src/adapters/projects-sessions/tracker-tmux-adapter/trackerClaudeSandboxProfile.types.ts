// @harness-uid u_5r4yfz7bnz

export interface TrackerClaudeSandboxProfile {
	/** Profile identifier, e.g. 'haiku-design' or 'haiku-default'. */
	name: string;
	/** Model substrings matched case-insensitively (e.g. ['haiku']). */
	models: readonly string[];
	/** Optional item kinds this profile applies to (e.g. ['design']). Omitted matches any kind. */
	itemKinds?: readonly string[];
	/** Built-in Claude Code tools exposed via --tools. */
	tools: readonly string[];
	/** Explicit --allowedTools allowlist for this profile. */
	allowedTools: readonly string[];
	/** Explicit --disallowedTools denylist (merged with baseline MCP and browser denials). */
	disallowedTools: readonly string[];
	/** Network domains allowed inside the Claude Code sandbox. */
	allowedDomains: readonly string[];
	/** Extra writable filesystem paths beyond the attempt worktree and tracker state directory. */
	extraAllowWrite?: readonly string[];
}

export interface TrackerClaudeSandboxContext {
	worktree?: string;
	gitDirectory?: string;
	stateDirectory?: string;
	trackerHosts?: readonly string[];
}
