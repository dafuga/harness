// @harness-uid u_sbz3zzk4fx
import type { ImpactReport, ImpactSide } from '../../src/core/development-tooling/impactTypes';
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import { graphTests } from '../../src/utils/reports-media/impactReport';
import { treeChanges } from '../../src/services/reports-media/impact-service/treeChanges';
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';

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

export function checkImpactSides(base: ImpactSide, head: ImpactSide): [ImpactSide, ImpactSide] {
	const before = new Set(graphTests(base.graph));
	const after = new Set(graphTests(head.graph));
	const testOnly = treeChanges(base.entries, head.entries).every(({ path, status }) => {
		const { classification } = classifyPath(path, status === 'removed' ? base.config : head.config);
		return (
			classification === 'ignored' || (status === 'modified' && before.has(path) && after.has(path))
		);
	});
	if (!testOnly) return [base, head];
	// Existing test entry points select themselves and their known dependents in both graphs.
	return [
		{ ...base, graph: { ...base.graph, uncertain: [] } },
		{ ...head, graph: { ...head.graph, uncertain: [] } }
	];
}
