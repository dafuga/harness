/** One test file's results, as Vitest's JSON report gives them. */
export interface Suite {
	name: string;
	status: string;
	startTime: number;
	endTime: number;
	assertionResults: { status: string; title: string }[];
}
