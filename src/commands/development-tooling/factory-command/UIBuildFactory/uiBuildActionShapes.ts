import type { FactoryActionShape } from '../factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });

/** What UIBuildFactory's benchmark action takes and returns. */
export const UI_BUILD_ACTION_SHAPES: Record<string, FactoryActionShape> = {
	'benchmark:run': shape(
		[
			'item?',
			'kind?',
			'pageId?',
			'target?',
			'commit?',
			'buildCommit?',
			'planCommit?',
			'approvedPlan?',
			'planPath?',
			'manifest?',
			'manifestPath?',
			'suite?',
			'device?',
			'landed-parts?',
			'ui-part-code?',
			'initial-receipt?',
			'build-receipt?',
			'landed-wave-parts?',
			'requeued-children?',
			'benchmark-budgets?',
			'benchmark-history?',
			'evidenceCommit?',
			'expectedModules?',
			'modules?',
			'calls?',
			'pageMetrics?'
		],
		['ok', 'passed', 'benchmark']
	)
};
