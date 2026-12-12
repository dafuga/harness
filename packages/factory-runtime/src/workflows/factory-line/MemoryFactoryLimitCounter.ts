// @harness-uid u_55beeoll6r
import type { FactoryLimitCounter, FactoryLimitUse } from './FactoryPermissionGuard.types';

/** A single synchronous check-and-charge section shared by in-process runners in tests. */
export class MemoryFactoryLimitCounter implements FactoryLimitCounter {
	private readonly counts = new Map<string, number>();

	async consume(use: FactoryLimitUse): Promise<string | null> {
		const { app, environment, actsFor, factory, action, scope, runId, time, limits } = use;
		// Different targets in one scope must not multiply a permission's allowance.
		const key = JSON.stringify([app, environment, actsFor, factory, action, scope]);
		const hour = Math.floor(time / 3_600_000);
		const day = Math.floor(hour / 24);
		const changes = [
			[this.next(key + '/run/' + runId), limits.maxPerRun, 'run'],
			[this.next(key + '/hour/' + hour), limits.maxPerHour, 'hour'],
			[this.next(key + '/day/' + day), limits.maxPerDay, 'day'],
			[this.next(key + '/spend', micros(use.costUsd)), micros(limits.maxSpendUsd), 'spend']
		] as const;
		for (const [change, cap, name] of changes) {
			if (!Number.isSafeInteger(change.value) || !(change.value <= (cap ?? Infinity))) {
				return name + ' limit exceeded';
			}
		}
		for (const [change] of changes) this.counts.set(change.key, change.value);
		return null;
	}

	private next(key: string, increment = 1): { key: string; value: number } {
		return { key, value: (this.counts.get(key) ?? 0) + increment };
	}
}

function micros(amount: number): number;
function micros(amount: number | undefined): number | undefined;
function micros(amount: number | undefined): number | undefined {
	if (amount === undefined) return undefined;
	const value = Math.round(amount * 1_000_000);
	return value / 1_000_000 === amount ? value : NaN;
}
