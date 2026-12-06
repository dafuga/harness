// @harness-uid u_sbz3zzk4fx
import { checkGit } from './checkGit';
import { installCheckDependencies } from './checkPlanning';
import type { BoundRepository } from './boundCheckPlan.types';
import type { CandidateTree, CheckPlan, SharedCheck } from './sharedCheck.types';

const fluora: BoundRepository = {
	name: 'fluora',
	// The lockfile needs a newer Bun than some computers have installed.
	install: {
		...installCheckDependencies,
		command: [
			'npm',
			'exec',
			'--yes',
			'--package=bun@1.4.5',
			'--',
			...installCheckDependencies.command
		]
	},
	setup: [tool('fluora:svelte-sync', 'svelte-kit', 'sync')],
	checks: (base) => [
		tool('fluora:app-types', 'svelte-check', '--tsconfig', './tsconfig.json'),
		tool(
			'fluora:extension-types',
			'svelte-check',
			'--workspace',
			'extensions/chrome',
			'--tsconfig',
			'./tsconfig.json'
		),
		tool('fluora:smoke', 'vitest', 'run', 'test/smoke.test.ts', '--maxWorkers=1'),
		affectedTests('fluora', base)
	]
};

const buildflexity: BoundRepository = {
	name: 'buildflexity',
	setup: [
		// Shared type imports and tests resolve the worker packages' own dependencies.
		workerDependencies('pdf-conversion-worker'),
		workerDependencies('model3d-worker'),
		tool('buildflexity:svelte-sync', 'svelte-kit', 'sync')
	],
	checks: (base) => [
		{
			id: 'buildflexity:app-types',
			// The app's type check exhausts Node's default heap.
			command: [
				'/usr/bin/env',
				'NODE_OPTIONS=--max-old-space-size=4096',
				...tool('', 'svelte-check', '--tsconfig', './tsconfig.json').command
			]
		},
		tool(
			'buildflexity:smoke',
			'vitest',
			'run',
			'src/utils/r2.cdnTtl.test.ts',
			'src/utils/r2.pdfConversionSigning.test.ts',
			'test/google-cdn-smoke.test.ts',
			'test/config/google-runtime.test.ts',
			'--maxWorkers=1'
		),
		affectedTests('buildflexity', base)
	]
};

/** Repositories without a Harness check script, keyed by lowercase GitHub name. */
const bindings: Record<string, BoundRepository> = {
	'dafuga/fluora': fluora,
	'dafuga/buildflexity': buildflexity,
	// BuildFlexity's former name, still used by existing checkouts.
	'dafuga/construction-management-site': buildflexity
};

export function isBoundRepository(repository: string): boolean {
	return Object.hasOwn(bindings, repository);
}

/** Bind known tools to the candidate snapshot without invoking its package check script. */
export function boundCheckPlan(candidate: CandidateTree): CheckPlan | undefined {
	if (!checkGit(candidate.repo, ['remote']).split('\n').includes('origin')) return;
	const origin = checkGit(candidate.repo, ['config', '--get-all', 'remote.origin.url']);
	const name =
		/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i
			.exec(origin)?.[1]
			?.toLowerCase();
	if (!name || !isBoundRepository(name)) return;
	const binding = bindings[name]!;
	const { install, setup } = binding;
	return { mode: 'focused', install, setup, checks: binding.checks(candidate.base) };
}

function tool(id: string, ...args: string[]): SharedCheck {
	return { id, command: ['bun', 'x', '--no-install', ...args] };
}

function affectedTests(name: string, base: string): SharedCheck {
	return tool(
		name + ':affected-tests',
		'vitest',
		'run',
		'--changed',
		base,
		'--maxWorkers=1',
		'--passWithNoTests'
	);
}

function workerDependencies(directory: string): SharedCheck {
	return {
		id: 'buildflexity:' + directory,
		command: ['npm', 'ci', '--prefix', directory, '--no-audit', '--no-fund']
	};
}
