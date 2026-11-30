import { expect, test } from 'vitest';
import { loadScope, loadVerificationFiles } from '../scripts/contract-pipeline/loadScope';
import { retainExternalBoundaries, validateMap } from '../scripts/contract-pipeline/validateMap';
import type { ModuleMap } from '../scripts/contract-pipeline/pipeline.types';

const rank = 'function.execution-runtimes-rank-resource-placement';
const score = 'function.execution-runtimes-score-resource-host';

test('rejects missing dependencies, duplicate responsibilities and cycles in the selected graph', async () => {
	const scope = await loadScope(process.cwd(), [rank, score]);
	const map: ModuleMap = {
		modules: scope.units.map(({ id, responsibility, manifest }) => ({
			id,
			responsibility,
			dependencies: Array.from(new Set(manifest.dependencies.map(({ unit }) => unit)), (owner) => ({
				owner,
				interface: owner,
				need: 'Use the registered boundary.'
			}))
		}))
	};
	const [rankPlan, scorePlan] = map.modules;
	const partial = {
		modules: [
			{
				...rankPlan,
				dependencies: [
					{
						owner: score,
						interface: 'scoreResourceHost, ResourceHostScore',
						need: 'Read the score.'
					}
				]
			},
			{ ...scorePlan, dependencies: [] }
		]
	};
	const expanded = retainExternalBoundaries(partial, scope);
	expect(
		expanded.modules[0].dependencies
			.filter(({ owner }) => owner === score)
			.map((edge) => edge.interface)
	).toEqual(['scoreResourceHost', 'ResourceHostScore']);
	expect(validateMap(expanded, scope).map(({ id }) => id)).toEqual([score, rank]);
	const removed = rankPlan.dependencies.pop()!;
	expect(() => validateMap(map, scope)).toThrow('omits dependencies');
	rankPlan.dependencies.push(removed);
	const purpose = scorePlan.responsibility;
	scorePlan.responsibility = rankPlan.responsibility.toUpperCase() + '!';
	expect(() => validateMap(map, scope)).toThrow('Duplicate module responsibility');
	scorePlan.responsibility = purpose;
	scope.units[1].manifest.dependencies.push({ unit: rank, via: 'import', origin: 'derived' });
	scorePlan.dependencies.push({
		owner: rank,
		interface: 'rankResourcePlacement',
		need: 'cycle fixture'
	});
	expect(() => validateMap(map, scope)).toThrow('dependency cycle');
});
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('binds disjoint verification files at the pinned source revision', async () => {
	const root = process.cwd();
	const scope = await loadScope(root, [rank, score]);
	const folder = await mkdtemp(join(tmpdir(), 'harness-contract-verification-'));
	const file = join(folder, 'verification.json');
	const valid = {
		[rank]: ['test/utils/execution-runtimes/rank-resource-placement.test.ts'],
		[score]: ['test/utils/execution-runtimes/score-resource-host.test.ts']
	};
	try {
		await writeFile(file, JSON.stringify({ ...valid, [score]: valid[rank] }));
		await expect(loadVerificationFiles(root, scope, file)).rejects.toThrow('must be disjoint');
		await writeFile(file, JSON.stringify({ ...valid, [score]: ['test/missing-proof.test.ts'] }));
		await expect(loadVerificationFiles(root, scope, file)).rejects.toThrow(
			'absent at the source commit'
		);
		await writeFile(file, JSON.stringify(valid));
		await expect(loadVerificationFiles(root, scope, file)).resolves.toEqual(valid);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
