// @harness-uid u_sbz3zzk4fx
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';
import type { PackageCheck, SharedCheck } from './sharedCheck.types';

/** Packages outside the unit graph, each covered by one root script instead of graph selection. */
export const packageChecks: readonly PackageCheck[] = [
	{
		root: 'packages/tracker-hub/',
		scripts: [
			'scripts/tracker-hub-migration/',
			'scripts/tracker-hub-export.ts',
			'scripts/tracker-spoke-switch.ts'
		],
		script: 'check:tracker-hub'
	}
];

export function inCheckedPackage(path: string): boolean {
	return packageChecks.some(({ root }) => path.startsWith(root));
}

/** Keep package files from widening selection; `packageChecksFor` runs their check instead. */
export function withoutCheckedPackages(side: RevisionSide): RevisionSide {
	const ignored = [...side.config.ignored, ...packageChecks.map(({ root }) => root)];
	return { ...side, config: { ...side.config, ignored } };
}

/** The package checks a set of changed paths needs, removed files included. */
export function packageChecksFor(paths: readonly string[]): SharedCheck[] {
	return packageChecks
		.filter(({ root, scripts }) =>
			paths.some((path) => [root, ...scripts].some((prefix) => path.startsWith(prefix)))
		)
		.map(({ script }) => ({ id: script, command: ['bun', 'run', script], timeoutMs: 900_000 }));
}
