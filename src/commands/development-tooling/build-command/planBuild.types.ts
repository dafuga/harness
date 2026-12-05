// @harness-uid u_kw7hf3onif
import type { BuildKind } from './buildStages.types';
import type { buildPlanDetails } from './buildPlanDetails';
import type { ContractEntry } from '../contracts-command/contracts.types';

export interface PlanScope {
	kind: BuildKind;
	name: string;
	base: string;
	source: string;
	input?: string;
	details?: Awaited<ReturnType<typeof buildPlanDetails>>;
	approvedInput: boolean;
	target: string;
	declared: string[];
	scope: Set<string>;
	entries: ContractEntry[];
}
