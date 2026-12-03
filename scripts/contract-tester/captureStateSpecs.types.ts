// @harness-uid u_34c4xlhr4a
import type { ContractStateEntry, UnitDoc } from './captureStateTypes';
import type { UntrustedValue } from './untrustedValue.types';

export type ContractInput = NonNullable<NonNullable<UnitDoc['contract']>['inputs']>[number];

/** Records one state candidate, or notes why it was skipped. */
export type RegisterState = (id: string, rec: Partial<ContractStateEntry>, reason: string) => void;

/** A parsed contract or task document: keys are known by name, values are narrowed where read. */
export type ContractSpec = Record<string, UntrustedValue>;
