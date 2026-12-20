import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { defineConfig } from 'vitest/config';
import { resourceWorkers } from './src/utils/execution-runtimes/resourceWorkers';
/** Test discovery stays private to the config which resolves it for each workspace. */
const testDiscoveryExcludes = [
	'packages/**',
	'**/node_modules/**',
	'dist/**',
	'work/**',
	'.cache/**'
];
// A workspace without a config of its own inherits this one, and Vitest resolves relative paths
// from that workspace. A helper this config owns is therefore named from this file; `setupFiles`
// stays relative on purpose, so each such workspace runs its own `test/setup.ts`.
const owned = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** Shared low-memory default: CPU count must not multiply whole test runtimes. */
export const testWorkers = { minWorkers: 1, maxWorkers: 1, ...resourceWorkers(process.env, 1) };
/** Load source observers only for evidence runs with a committed unit registry. */
export async function profilingPlugins() {
	const requested = process.env.HARNESS_RUNTIME_PROFILE_DIR ?? process.env.HARNESS_EVIDENCE_DIR;
	if (!requested || !existsSync(owned('./specification/units'))) return [];
	const { default: sourceProfilePlugins } = await import(
		owned('./src/adapters/verification-evidence/source-profile-adapter/runnerPlugins.js')
	);
	return sourceProfilePlugins(owned('./'));
}
// Approximate tens of seconds in the five-worker NUC run at e60410a13ab.
// Both hosts must use identical weights. Local Vitest caches differ between machines.
const weights = new Map(
	Object.entries({
		'budget-artifacts': 9,
		'budget-comparability': 9,
		'budget-performance': 13,
		budget: 4,
		'cli-output': 10,
		cli: 26,
		'ecosystem-adapters': 4,
		'explain-brevity': 4,
		'explain-steps': 4,
		'explain-versions': 5,
		'game-cli': 25,
		'history-attach': 4,
		'history-concurrency': 6,
		'history-corrupt': 6,
		'history-emitted': 6,
		'history-index': 5,
		'history-reason-steps': 10,
		'history-reasons': 5,
		'history-retention': 7,
		'history-sync': 4,
		hooks: 7,
		loop: 11,
		'measure-availability': 4,
		'measure-dependencies': 5,
		'module-tasks': 5,
		'tracker-node': 9,
		units: 4,
		'verify-build': 6,
		'verify-measures': 7,
		'verify-negative': 10,
		'verify-range': 9,
		'verify-snapshot': 8,
		'verify-stamped-build': 6,
		verify: 4
	})
);
function weight(file: TestSpecification) {
	const name = file.moduleId
		.split('/test/')
		.at(-1)!
		.replace(/\.e2e\.test\.ts$/, '');
	return weights.get(name) ?? 1;
}

export class ReleaseSequencer extends BaseSequencer {
	override async shard(files: TestSpecification[]) {
		const shard = this.ctx.config.shard;
		if (shard?.count !== 8 || !files.every((file) => file.moduleId.endsWith('.e2e.test.ts')))
			return super.shard(files);
		const slices = Array.from({ length: shard.count }, () => ({
			cost: 0,
			files: [] as TestSpecification[]
		}));
		const sorted = [...files].sort(
			(a, b) =>
				weight(b) - weight(a) || (a.moduleId < b.moduleId ? -1 : a.moduleId > b.moduleId ? 1 : 0)
		);
		for (const file of sorted) {
			const next = slices.reduce((a, b) => (a.cost <= b.cost ? a : b));
			next.files.push(file);
			next.cost += weight(file);
		}
		return slices[shard.index - 1].files;
	}
}

export default defineConfig(async () => ({
	plugins: await profilingPlugins(),
	resolve: {
		alias: {
			$reports: owned('./packages/reports/src'),
			$shared: owned('./packages/reports/src/components')
		}
	},
	test: {
		...testWorkers,
		sequence: { sequencer: ReleaseSequencer },
		...resourceWorkers(process.env, Number(process.env.HARNESS_RESOURCE_UNIT_WORKERS) || 1),
		// A fresh checkout has no generated SvelteKit configs; root tests resolve them.
		globalSetup: [owned('./test/svelteKitConfigs.ts')],
		setupFiles: ['test/setup.ts'],
		exclude: testDiscoveryExcludes
	}
}));
