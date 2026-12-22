import type { FactoryActionShape } from '../factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });

/** What UIRefineFactory's live outside actions take and return. */
export const REFINE_ACTION_SHAPES: Record<string, FactoryActionShape> = {
	'style-files:read': shape(['worktree', 'parts'], ['parts', 'tokens']),
	'style-files:commit': shape(
		['worktree', 'files', 'message', 'styles?', 'markup?'],
		['commit', 'files', 'skipped']
	),
	'style-files:restore': shape(['worktree', 'commit'], ['commit']),
	'unit-engine:measure': shape(
		['worktree', 'commit', 'parts', 'timeoutMs'],
		['commit', 'elapsedMs', 'cases']
	),
	'pull-request:open': shape(
		['branch', 'baseBranch?', 'title', 'body', 'draft'],
		['number', 'url', 'draft']
	),
	'land-factory:run': shape(['pr', 'targets', 'item?'], ['status', 'mergeCommit', 'note'])
};
