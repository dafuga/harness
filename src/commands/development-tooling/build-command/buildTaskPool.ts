// @harness-uid u_kw7hf3onif
import type { BuildBudget } from './buildTaskRun.types';

/** Run the job for every item, at most `limit` at once, starting them in the order given. */
export async function pooled<T>(items: T[], limit: number, job: (item: T) => Promise<unknown>) {
	let next = 0;
	const failures: unknown[] = [];
	const lane = async () => {
		while (next < items.length && !failures.length) {
			try {
				await job(items[next++]);
			} catch (error) {
				failures.push(error);
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
	if (failures.length) throw failures[0];
}

/**
 * Hold `reserveUsd` for each attempt before it is dispatched. `spent` reads what finished
 * attempts cost; an attempt waits while spend held by attempts in flight may still come back.
 */
export function buildBudget(
	spent: () => number,
	budgetUsd: number,
	reserveUsd: number
): BuildBudget {
	const cap = budgetUsd + 1e-9;
	let held = 0;
	let waiting: (() => void)[] = [];
	const affordable = () => spent() + reserveUsd <= cap;
	return {
		affordable,
		reserve: async () => {
			while (affordable() && spent() + held + reserveUsd > cap)
				await new Promise<void>((resolve) => waiting.push(resolve));
			if (!affordable()) return false;
			held += reserveUsd;
			return true;
		},
		release: () => {
			held -= reserveUsd;
			const woken = waiting;
			waiting = [];
			woken.forEach((wake) => wake());
		}
	};
}
