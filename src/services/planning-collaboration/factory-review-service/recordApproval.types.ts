// @harness-uid u_27pki2cjgo
export interface ApprovalTarget {
	root: string;
	/** Repository-relative path of the approved file (factory.json, plan.json, ...). */
	path: string;
	/** Repository-relative path of the approval record (approved.json). */
	approvalPath: string;
}

export interface ApprovalRecord {
	/** Extra string fields recorded with the approval, such as planHash. */
	[field: string]: string;
	commit: string;
	path: string;
	sha256: string;
}

export interface ApprovalStatus {
	state: 'current' | 'stale' | 'missing';
	record?: ApprovalRecord;
}
