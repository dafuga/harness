// @harness-uid u_hznixgorbq
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';
import type { ComponentManifest } from '../../src/core/development-tooling/unitTypes.types';

export type Operation = NonNullable<ComponentManifest['contract']['operations']>[number];
export type CoverageEntry = Pick<ContractEntry, 'id' | 'kind' | 'manifest' | 'states'>;
export interface CoverageRow {
	case: string;
	gap?: string;
}
export interface CoverageModule {
	unit: string;
	workspace: string;
	kind: string;
	pairedExamples: number;
	rows: CoverageRow[];
}
