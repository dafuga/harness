// @harness-uid u_q3wvoyuf3k
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const sampleLifetimeMs = 15 * 60_000;
const budgetSchema = z.object({
	fetchedAt: z.iso.datetime({ offset: true }),
	asOf: z.iso.datetime({ offset: true }),
	capUsd: z.number().positive(),
	spentMonthUsd: z.number().nonnegative(),
	remainingUsd: z.number().nonnegative()
});

/** Consume the portal sample written by the CoS muse-usage meter. */
export function trackerMuseBudget(now: number, home: string = homedir()) {
	try {
		const file = join(home, 'chief-of-staff', 'state', 'muse-usage-cache.json');
		const sample = budgetSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
		const fetchedAt = Date.parse(sample.fetchedAt);
		const observedAt = Date.parse(sample.asOf);
		if (
			fetchedAt > now ||
			observedAt > now ||
			now - Math.min(fetchedAt, observedAt) >= sampleLifetimeMs
		)
			return null;
		return {
			checked_at: sample.asOf,
			cap_usd: sample.capUsd,
			remaining_usd: Math.max(
				0,
				Math.min(sample.remainingUsd, sample.capUsd - sample.spentMonthUsd)
			)
		};
	} catch {
		return null;
	}
}

export function trackerMuseBudgetHold(now: number, home: string = homedir()): string | null {
	const budget = trackerMuseBudget(now, home);
	if (!budget) return 'Muse budget reading is unavailable or stale on this host';
	return budget.remaining_usd > 0 ? null : 'Muse monthly budget exhausted';
}
