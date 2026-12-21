export interface OpenBranch {
	readonly branch: string;
	readonly partsChanged: number;
	readonly lastTestedSha: string;
	readonly testingNow?: boolean;
	readonly notTested?: number;
	readonly commitsBehind?: number;
	readonly prNumber?: number | null;
}

export interface OpenBranchesProps {
	readonly branches: readonly OpenBranch[];
	readonly onOpen?: (branch: OpenBranch) => void;
}
