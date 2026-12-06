// @harness-uid u_sbz3zzk4fx
import type { defaultVerifyConfig } from '../../src/core/verification-evidence/verifyTypes';
import type { ImpactReport } from '../../src/core/development-tooling/impactTypes';
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';

export function checkSetup(steps: typeof defaultVerifyConfig.setup) {
	return steps.flatMap(({ command, timeoutMs, fullOnly }, index) => {
		if (/^bun install\b/.test(command)) return [];
		return [
			{ id: `setup:${index}`, command: ['/bin/sh', '-c', command], timeoutMs, browser: fullOnly }
		];
	});
}

export function unresolvedImports(side: RevisionSide): string[] {
	// Endpoint and resource URLs can be satisfied outside the source tree.
	return [...side.index.files.values()].flatMap(({ path, references }) =>
		references.flatMap(({ via, uncertain }) =>
			via !== 'http' && via !== 'url' && uncertain?.reason === 'unresolved-import'
				? [`${path} → ${uncertain.detail}`]
				: []
		)
	);
}

export function expansionReason(impact: ImpactReport): string {
	const causes = impact.uncertain.filter(
		({ reason }) => reason !== 'unresolved-import' && reason !== 'non-literal-import'
	);
	return (
		causes
			.slice(0, 3)
			.map(({ reason, node }) => `${reason}: ${node}`)
			.join(', ') || 'Dependency graph widened test selection.'
	);
}
