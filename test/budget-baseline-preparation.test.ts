import type { Refusal } from './budget-baseline-preparation.test.types';
import { existsSync } from 'node:fs';
import { expect, inject, test } from 'vitest';
import { baselineRepo, type VerifyOutcome, type VerifyRepo } from './support/verifyRepo';

/** Prepares a baseline, keeping each actual verification; `starve` empties the second one. */
async function prepare(starve: boolean) {
	const seen: { repo?: VerifyRepo; outcomes: VerifyOutcome[] } = { outcomes: [] };
	const result = await baselineRepo(async (repo) => {
		seen.repo = repo;
		const verify = repo.verify;
		repo.verify = async (args, env = {}) => {
			const second = starve && seen.outcomes.length === 1;
			const outcome = await verify(args, second ? { ...env, FIXTURE_NO_BENCH: '1' } : env);
			seen.outcomes.push(outcome);
			return outcome;
		};
	}).then(
		(repo) => ({ returned: repo }),
		(error: unknown) => ({ refused: error as Refusal })
	);
	return { seen, result };
}
const title = (outcome: VerifyOutcome) =>
	outcome.record.budgets.findings.find(
		(item) => item.unit === 'service.title' && item.metric.startsWith('latency')
	);

test('a prepared baseline whose second verification fails is refused, its failed record kept', async () => {
	const { seen, result } = await prepare(true);
	try {
		expect(seen.outcomes).toHaveLength(2);
		const second = seen.outcomes[1];
		expect(second.exitCode).toBe(1);
		expect(title(second)).toMatchObject({ status: 'missing-measurement', measured: null });
		expect(second.record.failures).toContainEqual(expect.stringContaining('service.title'));
		// The repository is not advertised as clean: it is refused with the record that failed.
		expect(Object.keys(result)).toEqual(['refused']);
		const refused = 'refused' in result ? result.refused : undefined;
		expect(refused?.outcome).toBe(second);
		expect(refused?.repo?.root).toBe(seen.repo?.root);
		expect(refused?.message).toContain(second.directory);
		for (const failure of second.record.failures) expect(refused?.message).toContain(failure);
		expect(existsSync(second.directory)).toBe(true);
	} finally {
		await seen.repo?.dispose();
	}
}, 180_000);

test('a valid prepared baseline is returned once its second verification passed', async () => {
	const { seen, result } = await prepare(false);
	try {
		expect(seen.outcomes).toHaveLength(2);
		expect(seen.outcomes[1].exitCode).toBe(0);
		expect(seen.outcomes[1].record.failures).toEqual([]);
		expect('returned' in result ? result.returned.root : undefined).toBe(seen.repo?.root);
	} finally {
		await seen.repo?.dispose();
	}
}, 180_000);

test('default baselines have independent Git state and files even after their creator exits', async () => {
	const first = await baselineRepo();
	const head = await first.git(['rev-parse', 'HEAD^{tree}']);
	try {
		await first.write('unique.txt', 'first only');
		await first.commit('feat: private change');
	} finally {
		await first.dispose();
	}
	const next = await baselineRepo();
	try {
		expect(await next.git(['rev-parse', 'HEAD^{tree}'])).toBe(head);
		const seed = inject('verifiedFixtureDirectory');
		if (seed) expect(existsSync(seed + '/demo/.git')).toBe(true);
		expect(existsSync(next.root + '/unique.txt')).toBe(false);
		expect(await next.git(['status', '--porcelain'])).toBe('');
	} finally {
		await next.dispose();
	}
}, 180_000);
