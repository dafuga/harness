// @harness-uid u_q4pn7ck2sd
/** Runs one Git command in the repository; it must throw when Git fails. */
export type PublishGit = (args: string[]) => string | Promise<string>;

export interface PublishToGitSettings {
	/** Topic branches (never main or master), and plan refs named by their own commit. */
	allow: readonly ('topic' | 'plan')[];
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
