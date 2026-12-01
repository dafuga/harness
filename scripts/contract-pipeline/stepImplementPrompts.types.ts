// @harness-uid u_h2cj5iwl23
import type { SourceFile } from './stepContext.types';

/** One contract check as a task document stores it, with or without the tester's data. */
export interface CheckRow {
	caseId: string;
	title?: string;
	[field: string]: unknown;
}

/** Which form of each check the model is shown. */
export interface ShownChecks {
	/** The rows the shared tester decides from, by caseId: the judge's own rows, data included. */
	judge: Map<string, CheckRow>;
	/** Checks the frozen test decided instead: their judge is that test, not the row. */
	fallback: string[];
}

/** The contract details of the frozen task; its checks are listed apart, as the judge has them. */
export type ContractDetails = { exampleTests: CheckRow[]; [field: string]: unknown };

export interface ContractPromptInput {
	unit: string;
	files: string[];
	contract: unknown;
	details: ContractDetails;
	judge: Map<string, CheckRow>;
	dependencies: SourceFile[];
	omitted: string[];
}

export interface FilePromptInput {
	file: string;
	/** The import lines of the withheld file: the only import paths the model may write. */
	imports: string[];
	/** The module's other files as the model wrote them. */
	others: SourceFile[];
	current: string;
	template: string;
	failures?: string;
}
