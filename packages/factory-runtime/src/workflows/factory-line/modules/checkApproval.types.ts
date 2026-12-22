// @harness-uid u_cat7rn4xqe
export interface ApprovalReaders {
	/** Runs one Git command in the repository root and returns its bytes; throws when Git fails. */
	git: (args: string[]) => Buffer;
	/** The bytes on disk, or undefined when the file is missing. */
	readFile: (path: string) => Buffer | undefined;
}

export interface ApprovalCheckRequest {
	/** Path of the approved file, relative to the root. */
	path: string;
	/** Path of its approval record, relative to the root. */
	approvalPath: string;
}

export interface CheckedRecord {
	[field: string]: string;
	commit: string;
	path: string;
	sha256: string;
}

export type ApprovalCheck =
	| { approved: true; record: CheckedRecord }
	| { approved: false; reason: 'missing' | 'changed'; record?: CheckedRecord };
