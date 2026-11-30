import { expect, test } from 'vitest';
import { loadScope } from '../scripts/contract-pipeline/loadScope';
import { validateMap } from '../scripts/contract-pipeline/validateMap';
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
