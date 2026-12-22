import type { FactoryActionShape } from './factoryActionShapes.types';

/** The live adapter behind `benchmark:run`. */
export const BENCHMARK_RUN: FactoryActionShape = {
	takes: [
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
	returns: ['ok', 'passed', 'benchmark']
};

/** The live adapter behind `run-target-factory:run`; it needs a name or a planPath. */
export const RUN_TARGET_FACTORY: FactoryActionShape = {
	takes: ['name?', 'planPath?', 'flow?', 'inputs?', 'mock?', 'budgetUsd?', 'maxModel?'],
	returns: [
		'ok',
		'status',
		'stoppedAt',
		'stepResults',
		'targetOutputs',
		'costUsd',
		'paidCalls',
		'receiptPath'
	]
};
