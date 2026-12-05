// @harness-uid u_5xyk6edmo2
import type { ImpactSide } from '../../../core/development-tooling/impactTypes';

export interface Sides {
	base: ImpactSide;
	head: ImpactSide;
}

export interface SeededChange {
	path: string;
	classification: string;
	sides: Sides;
}
