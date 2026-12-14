// @harness-uid u_xttunbfa5w
import type { FactoryBudget } from '../../validators/factory-spec/FactorySpec.types';
import { FactoryLineError } from './FactoryLineError';

const EPSILON = 1e-9;

/** Holds a run's spend: money is reserved before a call and settled (or released) after it. */
export class FactorySpendLedger {
	private spent = 0;
	private reserved = 0;

	constructor(private readonly budget: FactoryBudget) {}

	get spentUsd(): number {
		return this.spent;
	}

	/** Counts spend from receipts a resumed run reuses. */
	restore(costUsd: number): void {
		this.spent += costUsd;
	}

	reserve(amountUsd: number): number {
		const cap = this.budget.maxRunUsd;
		if (this.spent + this.reserved + amountUsd > cap + EPSILON) {
			throw new FactoryLineError(
				`budget refused: reserving $${amountUsd} would pass the factory cap of $${cap} ` +
					`($${this.spent} spent, $${this.reserved} reserved)`
			);
		}
		this.reserved += amountUsd;
		return amountUsd;
	}

	settle(reservationUsd: number, costUsd: number): void {
		this.reserved -= reservationUsd;
		this.spent += costUsd;
	}

	release(reservationUsd: number): void {
		this.reserved -= reservationUsd;
	}
}
