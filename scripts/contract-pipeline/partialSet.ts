// @harness-uid u_h2cj5iwl23
import type { Draft, PlannedModule } from './pipeline.types';

/** With HARNESS_CONTRACT_KEEP_GOING=1 one contract that cannot be written does not stop the set. */
export const keepGoing = () => process.env.HARNESS_CONTRACT_KEEP_GOING === '1';

const failures: string[] = [];

/** Settle every writer batch. A failed batch yields no drafts when keep-going is on, else it throws. */
export async function completeBatches<T>(jobs: Promise<T[]>[]): Promise<T[][]> {
	const results = await Promise.allSettled(jobs);
	return results.map((result) => {
		if (result.status === 'fulfilled') return result.value;
		if (!keepGoing()) throw result.reason;
		failures.push(result.reason instanceof Error ? result.reason.message.slice(0, 300) : 'unknown');
		return [];
	});
}

/** The modules that have a contract, in map order. A set with no contract at all still fails. */
export function writtenContracts(
	modules: PlannedModule[],
	drafts: (Draft | undefined)[],
	record: (event: object) => void
) {
	const missing = modules.filter((_, index) => !drafts[index]).map(({ id }) => id);
	if (missing.length)
		record({ event: 'contracts-missing', units: missing, reasons: failures.splice(0) });
	const kept = modules.flatMap((unit, index) => {
		const draft = drafts[index];
		return draft ? [{ unit, draft }] : [];
	});
	if (!kept.length) throw new Error('No contract of the set could be written.');
	return { modules: kept.map(({ unit }) => unit), drafts: kept.map(({ draft }) => draft) };
}
