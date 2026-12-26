// @harness-uid u_q4pn7ck2sd
/** Runs one Git command in the repository; it must throw when Git fails. */
export type PublishGit = (args: string[]) => string | Promise<string>;
export type QuietGit = (...args: string[]) => Promise<string>;

export interface PublishToGitSettings {
	/**
	 * Required. `topic`: any branch; `build`: only build/... branches; `plan`: plan refs named
	 * by their own commit. main, master and hub-finish-batch are refused under every value.
	 */
	allow: readonly ('topic' | 'plan' | 'build')[];
}

export interface PublishRequest {
	ref: string;
	remote: unknown;
	/** When given, the ref must still point here. */
	expectedCommit?: unknown;
}

export interface Published {
	ref: string;
	dest: string;
	sha: string;
}
