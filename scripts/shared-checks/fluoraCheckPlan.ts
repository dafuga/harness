// @harness-uid u_sbz3zzk4fx
import { checkGit } from './checkGit';
import type { CandidateTree, CheckPlan } from './sharedCheck.types';

export const fluoraLandingRepository = 'dafuga/fluora';
export const fluoraCheckIds = [
	'fluora:app-types',
	'fluora:extension-types',
	'fluora:smoke',
	'fluora:affected-tests'
] as const;

/** Bind known Fluora tools to the candidate snapshot without invoking its package check script. */
export function fluoraCheckPlan(candidate: CandidateTree): CheckPlan | undefined {
	if (!checkGit(candidate.repo, ['remote']).split('\n').includes('origin')) return;
	const origin = checkGit(candidate.repo, ['config', '--get-all', 'remote.origin.url']);
	if (
		!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)dafuga\/fluora(?:\.git)?\/?$/i.test(
			origin
		)
	)
		return;
	const checks = [
		['svelte-check', '--tsconfig', './tsconfig.json'],
		['svelte-check', '--workspace', 'extensions/chrome', '--tsconfig', './tsconfig.json'],
		['vitest', 'run', 'test/smoke.test.ts', '--maxWorkers=1'],
		['vitest', 'run', '--changed', candidate.base, '--maxWorkers=1', '--passWithNoTests']
	];
	return {
		mode: 'focused',
		setup: [
			{
				id: 'fluora:svelte-sync',
				command: ['bun', 'x', '--no-install', 'svelte-kit', 'sync']
			}
		],
		checks: checks.map((args, index) => ({
			id: fluoraCheckIds[index]!,
			command: ['bun', 'x', '--no-install', ...args]
		}))
	};
}
