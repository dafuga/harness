import { describe, expect, it } from 'vitest';
import { testerBag } from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTestsChecks';
import { uiPartTransportInputFromBag } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTrackerRunner';
import type { UiFilterRule } from '../src/commands/development-tooling/factory-command/uiWiringFilterRules';

/**
 * Named exception list for intentional shape differences between
 * single-state part-review (test-part-and-eye-review) and batched run-test-factory.
 * Any other key divergence is a bug (e.g. testerBag dropping filterRules, which rejected Tasks 3x).
 */
const PART_REVIEW_ONLY_EXCEPTIONS = new Set(['state', 'visualFixture']);
const TEST_FACTORY_BATCH_ONLY_EXCEPTIONS = new Set(['stateBatch']);

const TASKS_PAGE = 'packages/reports/src/built/pages/HubTasksPage.svelte';
const SAMPLE_FILTER_RULES: UiFilterRule[] = [
	{ selector: 'button#pg-filter-all', actionProp: 'filterAll', collectionProp: 'tasks', matchField: 'status', allowedValues: '*' },
	{ selector: 'button#pg-filter-blocked', actionProp: 'filterBlocked', collectionProp: 'tasks', matchField: 'status', allowedValues: ['blocked'] }
];

const FULL_BUILD_BAG: Record<string, unknown> = {
	planCommit: 'a'.repeat(40),
	planPath: 'output/build-plans/Tasks/run-1/plan.json',
	planSha256: 'b'.repeat(64),
	uiTheme: 'light',
	projectId: 'harness',
	'prepared-targets': [
		{
			part: 'HubTasksPage',
			target: TASKS_PAGE,
			path: TASKS_PAGE,
			componentName: 'HubTasksPage',
			content: 'HubTasksPage',
			sharedDependencies: [],
			planSha256: 'b'.repeat(64)
		}
	],
	'judge-rows': [{ part: 'HubTasksPage', status: 'pending-review' }],
	'ui-part-code': JSON.stringify({ files: [{ path: TASKS_PAGE, content: '<main data-part="HubTasksPage"></main>' }] }),
	'module-test-result': { ok: true, passed: true, codeSha256: 'c'.repeat(64) },
	filterRules: SAMPLE_FILTER_RULES,
	approvedPlan: {
		schemaVersion: 1,
		name: 'Tasks',
		uiWiring: {
			target: 'HubTasksPage',
			bindings: [
				{ kind: 'field', selector: 'ul.ny-grid', component: TASKS_PAGE, prop: 'tasks', factory: 'ReadTasks', step: 'tasks' },
				{ kind: 'action', selector: 'button#pg-filter-all', component: TASKS_PAGE, prop: 'filterAll', factory: 'ui-local', step: 'filter' },
				{ kind: 'action', selector: 'button#pg-filter-blocked', component: TASKS_PAGE, prop: 'filterBlocked', factory: 'ui-local', step: 'filter' }
			],
			states: [{ name: 'populated', fixtureProps: { [TASKS_PAGE]: { tasks: [{ id: 't1', title: 'One', status: 'blocked' }] } } }]
		}
	}
};

describe('Field parity between part review (test-part-and-eye-review) and run-test-factory requests', () => {
	it('preserves every transport field identically between part-review and batched run-test-factory (modulo named exception list)', () => {
		const partReviewReq = uiPartTransportInputFromBag(FULL_BUILD_BAG, {
			part: 'HubTasksPage',
			target: TASKS_PAGE,
			state: 'populated',
			visualFixture: { props: { tasks: [] } }
		});

		const runTestFactoryBag = testerBag(FULL_BUILD_BAG, FULL_BUILD_BAG.planSha256);
		const testFactoryReq = uiPartTransportInputFromBag(runTestFactoryBag, {
			part: 'HubTasksPage',
			target: TASKS_PAGE,
			stateBatch: [{ state: 'populated', visualFixture: { props: { tasks: [] } } }]
		});

		const partReviewKeys = Object.keys(partReviewReq).sort();
		const testFactoryKeys = Object.keys(testFactoryReq).sort();

		const missingFromTestFactory = partReviewKeys.filter(
			(k) => !testFactoryKeys.includes(k) && !PART_REVIEW_ONLY_EXCEPTIONS.has(k)
		);
		const unexpectedInTestFactory = testFactoryKeys.filter(
			(k) => !partReviewKeys.includes(k) && !TEST_FACTORY_BATCH_ONLY_EXCEPTIONS.has(k)
		);

		expect(missingFromTestFactory, 'Fields present in part-review but dropped by testerBag/run-test-factory').toEqual([]);
		expect(unexpectedInTestFactory, 'Fields present in run-test-factory but missing from part-review').toEqual([]);

		// Every shared field must carry the exact same value in both requests
		const sharedKeys = partReviewKeys.filter((k) => testFactoryKeys.includes(k));
		expect(sharedKeys.length).toBeGreaterThanOrEqual(10);
		for (const key of sharedKeys) {
			expect(
				(testFactoryReq as Record<string, unknown>)[key],
				`Shared transport field "${key}" diverged between part-review and run-test-factory`
			).toEqual((partReviewReq as Record<string, unknown>)[key]);
		}
	});

	it('also resolves filterRules from approvedPlan inside testerBag when not pre-populated on inputs', () => {
		const { filterRules: _omitted, ...bagWithoutDirectRules } = FULL_BUILD_BAG;
		const runTestFactoryBag = testerBag(bagWithoutDirectRules, FULL_BUILD_BAG.planSha256);
		const testFactoryReq = uiPartTransportInputFromBag(runTestFactoryBag, {
			part: 'HubTasksPage',
			target: TASKS_PAGE,
			stateBatch: [{ state: 'populated', visualFixture: { props: { tasks: [] } } }]
		});
		expect(testFactoryReq.filterRules).toBeDefined();
		expect(testFactoryReq.filterRules!.map((r) => r.actionProp)).toEqual(['filterAll', 'filterBlocked']);
	});
});
