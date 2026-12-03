// @harness-uid u_h2ljl6xv6b
import type { CallOutcome } from './callRowSchema.types';
import type { RowShadowResult } from './shadowTypes';

export type Decision = CallOutcome | Pick<RowShadowResult, 'verdict' | 'stage' | 'reason'>;

export interface UnitFiles {
	/** Source files the unit owns, as its registry entry lists them. */
	owned: string[];
	/** Source files of the units it declares as dependencies. */
	reachable: string[];
}
