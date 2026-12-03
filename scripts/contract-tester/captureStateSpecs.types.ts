// @harness-uid u_34c4xlhr4a
import type { ContractStateEntry, UnitDoc } from './captureStateTypes';

export type ContractInput = NonNullable<NonNullable<UnitDoc['contract']>['inputs']>[number];

/** Records one state candidate, or notes why it was skipped. */
export type RegisterState = (id: string, rec: Partial<ContractStateEntry>, reason: string) => void;
