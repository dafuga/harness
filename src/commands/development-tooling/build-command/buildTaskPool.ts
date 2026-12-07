// @harness-uid u_kw7hf3onif
import type { BuildBudget } from './buildTaskRun.types';

/**
 * Run the job for every item, at most `limit` at once, starting them in the order given. While
 * work of the pool is left and a slot is free, `more` may name items that join the queue.
 */
export async function pooled<T>(
	items: T[],
	limit: number,
	job: (item: T) => Promise<unknown>,
	more?: () => Promise<T[]>
) {
	const queue = [...items];
	const running = new Set<Promise<void>>();
	const failures: unknown[] = [];
	const start = (item: T) => {
		const one: Promise<void> = job(item)
			.then(() => undefined)
			.catch((error: unknown) => void failures.push(error))
			.finally(() => running.delete(one));
		running.add(one);
	};
	const fill = () => {
		while (queue.length && running.size < limit && !failures.length) start(queue.shift()!);
		return running.size > 0;
	};
	// Asked when a slot is free: at the start, and again each time a job has ended.
	let ask = Boolean(more);
	while (fill()) {
		if (ask && running.size < limit && !failures.length) {
			ask = false;
			queue.push(...(await more!()));
			// The jobs may all have ended meanwhile: look again before waiting on one.
			continue;
		}
		await Promise.race(running);
		ask = Boolean(more);
	}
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
