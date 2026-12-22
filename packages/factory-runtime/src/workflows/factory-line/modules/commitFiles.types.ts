// @harness-uid u_cmt5yqk2rd
/**
 * Runs one Git command in the repository and must throw when Git fails. With `index`, the
 * command uses that file as its index. Each caller keeps its own hardened environment.
 */
export type CommitGit = (
	args: string[],
	options: { index?: string; input?: Buffer }
) => string | Promise<string>;

export interface CommitFilesRequest {
	parent: string;
	/** Repository paths and their exact bytes, stored as plain files. */
	files: readonly { path: string; bytes: string | Buffer }[];
	message: string;
}

export interface CommittedFiles {
	commit: string;
	/** Lets a caller refuse a commit that changes nothing. */
	tree: string;
}

export interface CommitWorkingRequest {
	/** Paths whose working-tree content goes into the commit. */
	files: readonly string[];
	message: string;
	/** The first parent's tree is the base. */
	parents: readonly string[];
}
