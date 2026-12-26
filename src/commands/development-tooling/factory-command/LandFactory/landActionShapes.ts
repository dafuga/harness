import type { FactoryActionShape } from '../factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });

/** What LandFactory's live outside actions take and return. */
export const LAND_ACTION_SHAPES: Record<string, FactoryActionShape> = {
	'git:read': shape(
		['query?', 'baseBranch?', 'headBranch?', 'pr?', 'headCommit?', 'baseCommit?', 'worktree?'],
		['staged', 'baseCommit', 'sourceCommit', 'headCommit', 'rebased', 'worktree', 'files', 'parts']
	),
	'github:read': shape(['query', 'mode', 'pr?', 'batchBranch'], ['pulls', 'headCommit', 'state']),
	'dependency-graph:read': shape(
		[
			'query',
			'worktree',
			'baseCommit',
			'headCommit',
			'scope?',
			'files?',
			'targets?',
			'units?',
			'pulls?'
		],
		['units', 'parts', 'reach']
	),
	'unit-engine:run': shape(
		['worktree', 'headCommit', 'baseCommit', 'units', 'scope'],
		['headCommit', 'rows', 'baseline', 'cached', 'elapsedMs']
	),
	'pull-request:merge': shape(
		[
			'mode',
			'method',
			'sourceCommit',
			'headCommit',
			'baseCommit',
			'baseBranch',
			'headBranch',
			'worktree',
			'pr?'
		],
		['status', 'mergeCommit']
	)
};
