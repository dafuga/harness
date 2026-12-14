import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	filterRulesPromptSection,
	hollowFilterSourceIssues,
	orderFilterRulesForSweep,
	planFilterRuleIssues,
	resolvePlanFilterRules,
	verifyRenderedFilterEffect,
	type UiFilterRule
} from '../src/commands/development-tooling/factory-command/uiWiringFilterRules';
import { matchFilterRuleForState, resolveFilterRulesFromPlan } from '../src/commands/development-tooling/factory-command/factoryRunUiFilterSweep';
import { testerBag } from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTestsChecks';
import {
	DETERMINISTIC_STOP_RE,
	classifyVisualRepairFailure
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairClassify';
import { uiPartTransportInputFromBag } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTrackerRunner';
import { loadApprovedFilterRules } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignSpecs';
import { collectMissingPageContent, requirementsFromFixture } from '../src/commands/development-tooling/factory-command/factoryRunUiPageProof';
import { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const TASKS_PAGE = 'packages/reports/src/built/pages/HubTasksPage.svelte';

const TASKS_063441_PLAN = {
	target: 'HubTasksPage',
	bindings: [
		{ kind: 'field', selector: 'ul.ny-grid', component: TASKS_PAGE, prop: 'tasks', factory: 'ReadTasks', step: 'tasks' },
		{ kind: 'action', selector: 'button#pg-filter-all', component: TASKS_PAGE, prop: 'filterAll', factory: 'ui-local', step: 'filter' },
		{ kind: 'action', selector: 'button#pg-filter-in-progress', component: TASKS_PAGE, prop: 'filterInProgress', factory: 'ui-local', step: 'filter' },
		{ kind: 'action', selector: 'button#pg-filter-blocked', component: TASKS_PAGE, prop: 'filterBlocked', factory: 'ui-local', step: 'filter' },
		{ kind: 'action', selector: 'button#pg-filter-done', component: TASKS_PAGE, prop: 'filterDone', factory: 'ui-local', step: 'filter' }
	],
	states: [
		{
			name: 'populated',
			shows: 'All tasks',
			fixtureProps: {
				[TASKS_PAGE]: {
					tasks: [
						{ id: 't1', title: 'Restore workspace bridge', status: 'blocked' },
						{ id: 't2', title: 'Check tablet layout', status: 'in-progress' }
					]
				}
			}
		},
		{ name: 'filterBlocked', shows: 'Only blocked tasks; shows "No blocked tasks" when empty' },
		{ name: 'filterDone', shows: 'Only done tasks; shows "No done tasks" when empty' }
	]
};

const TASKS_063441_HOLLOW_SOURCE = `<script lang="ts">
import type { HubTasksPageProps } from './HubTasksPage.types';
let { tasks = [], initialStatus = 'all', filterAll = () => {}, filterInProgress = () => {}, filterBlocked = () => {}, filterDone = () => {} }: HubTasksPageProps = $props();
let activeFilter = $state(initialStatus);
</script>
<main data-part="HubTasksPage">
  <button id="pg-filter-all" data-action="filterAll" aria-pressed={activeFilter === 'all'} onclick={() => { activeFilter = 'all'; filterAll(); }}>All</button>
  <button id="pg-filter-blocked" data-action="filterBlocked" aria-pressed={activeFilter === 'blocked'} onclick={() => { activeFilter = 'blocked'; filterBlocked(); }}>Blocked</button>
  <button id="pg-filter-done" data-action="filterDone" aria-pressed={activeFilter === 'done'} onclick={() => { activeFilter = 'done'; filterDone(); }}>Done</button>
  <ul data-field="tasks">{#each tasks as row (row.id)}<li>{row.title}</li>{/each}</ul>
</main>`;

const TASKS_FIXED_SOURCE = `<script lang="ts">
import type { HubTasksPageProps } from './HubTasksPage.types';
let { tasks = [], initialStatus = 'all', filterAll = () => {}, filterInProgress = () => {}, filterBlocked = () => {}, filterDone = () => {} }: HubTasksPageProps = $props();
let activeFilter = $state(initialStatus);
const filtered = $derived(activeFilter === 'all' ? tasks : tasks.filter((row) => row.status === activeFilter));
</script>
<main data-part="HubTasksPage">
  <ul data-field="tasks">{#each filtered as row (row.id)}<li>{row.title}</li>{/each}</ul>
</main>`;

describe('UI local filter effect guard (Tasks 063441 regression + general contract)', () => {
	it('rejects Tasks 063441 hollow filter source that only flips aria-pressed', () => {
		const issues = hollowFilterSourceIssues(TASKS_063441_HOLLOW_SOURCE, TASKS_PAGE, TASKS_063441_PLAN);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('without filtering "tasks"');
		expect(issues[0]).toContain('filterBlocked: status in ["blocked"]');
		expect(issues[0]).toContain('filterDone: status in ["done", "completed"]');
	});

	it('accepts fixed Tasks source, v12.1 Scheduled source, and v12.1 Vault source', () => {
		expect(hollowFilterSourceIssues(TASKS_FIXED_SOURCE, TASKS_PAGE, TASKS_063441_PLAN)).toEqual([]);

		const scheduledPage = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const scheduledPlan = {
			target: 'HubScheduledPage',
			bindings: [
				{ kind: 'field', selector: 'ul.ny-grid', component: scheduledPage, prop: 'scheduled', factory: 'ReadScheduled', step: 'scheduled' },
				{ kind: 'action', selector: 'button#pg-all', component: scheduledPage, prop: 'all', factory: 'ui-local', step: 'all' },
				{ kind: 'action', selector: 'button#pg-tracker', component: scheduledPage, prop: 'tracker', factory: 'ui-local', step: 'tracker' },
				{ kind: 'action', selector: 'button#pg-claude', component: scheduledPage, prop: 'claude', factory: 'ui-local', step: 'claude' }
			],
			states: [{ name: 'populated', fixtureProps: { [scheduledPage]: { scheduled: [{ id: 's1', title: 'Sync', source: 'tracker' }] } } }]
		};
		const scheduledSrc = `<script lang="ts">const filtered = $derived(activeFilter === 'all' ? scheduled : scheduled.filter((row) => row.source === activeFilter));</script><ul data-field="scheduled">{#each scheduled as row (row.id)}{#if activeFilter === 'all' || row.source === activeFilter}<li>{row.title}</li>{/if}{/each}</ul>`;
		expect(hollowFilterSourceIssues(scheduledSrc, scheduledPage, scheduledPlan)).toEqual([]);

		const vaultPage = 'packages/reports/src/built/pages/HubVaultPage.svelte';
		const vaultPlan = {
			target: 'HubVaultPage',
			bindings: [
				{ kind: 'field', selector: 'ul.ny-grid', component: vaultPage, prop: 'requests', factory: 'ReadVault', step: 'requests' },
				{ kind: 'action', selector: 'button#pg-pending', component: vaultPage, prop: 'pending', factory: 'ui-local', step: 'pending' },
				{ kind: 'action', selector: 'button#pg-history', component: vaultPage, prop: 'history', factory: 'ui-local', step: 'history' }
			],
			states: [{ name: 'populated', fixtureProps: { [vaultPage]: { requests: [{ id: 'v1', title: 'Key', status: 'pending' }] } } }]
		};
		const vaultSrc = `<script lang="ts">const visibleCount = $derived((requests ?? []).filter((row) => activeFilter === 'pending' ? row.status === 'pending' : row.status !== 'pending').length);</script><ul data-field="requests">{#each requests as row (row.id)}{#if activeFilter === 'pending' ? row.status === 'pending' : row.status !== 'pending'}<li>{row.title}</li>{/if}{/each}</ul>`;
		expect(hollowFilterSourceIssues(vaultSrc, vaultPage, vaultPlan)).toEqual([]);
	});

	it('flags Tasks 063441 rendered output where filterBlocked/filterDone keep excluded rows visible', () => {
		const rules = resolvePlanFilterRules(TASKS_063441_PLAN);
		const rows = TASKS_063441_PLAN.states[0].fixtureProps![TASKS_PAGE].tasks;
		const blockedRule = rules.find((r) => r.selector === 'button#pg-filter-blocked')!;
		const doneRule = rules.find((r) => r.selector === 'button#pg-filter-done')!;

		const hollowRendered = 'Tasks\nAll In progress Blocked Done\nRestore workspace bridge\nCheck tablet layout';
		const blockedIssues = verifyRenderedFilterEffect(hollowRendered, rows, blockedRule);
		expect(blockedIssues).toHaveLength(1);
		expect(blockedIssues[0]).toContain('Check tablet layout');
		expect(blockedIssues[0]).toContain('still visible');

		const doneIssues = verifyRenderedFilterEffect(hollowRendered, rows, doneRule);
		expect(doneIssues.some((i) => i.includes('Restore workspace bridge'))).toBe(true);
		expect(doneIssues.some((i) => i.includes('Check tablet layout'))).toBe(true);
		expect(doneIssues.some((i) => i.includes('No done tasks'))).toBe(true);

		expect(verifyRenderedFilterEffect('Tasks\nRestore workspace bridge', rows, blockedRule)).toEqual([]);
		expect(verifyRenderedFilterEffect('Tasks\nNo done tasks', rows, doneRule)).toEqual([]);
	});

	it('supports general explicit filterRules in the plan schema and builder prompt', () => {
		const rules: UiFilterRule[] = [
			{ selector: 'button#flt-all', actionProp: 'showAll', collectionProp: 'orders', matchField: 'priority', allowedValues: '*' },
			{ selector: 'button#flt-urgent', actionProp: 'showUrgent', collectionProp: 'orders', matchField: 'priority', allowedValues: ['urgent'], emptyText: 'No urgent orders' },
			{ selector: 'button#flt-active', actionProp: 'showActive', collectionProp: 'orders', matchField: 'priority', allowedValues: { notIn: ['archived'] } }
		];
		const parsed = wiring.parse({
			version: 1,
			target: 'OrdersPage',
			inventory: [],
			bindings: [],
			filterRules: rules,
			states: [],
			issues: []
		});
		expect(parsed.filterRules).toEqual(rules);

		const prompt = filterRulesPromptSection(parsed);
		expect(prompt).toContain('button#flt-urgent (showUrgent): filter "orders" where row.priority is in ["urgent"] (when 0 rows match, show "No urgent orders")');
		expect(prompt).toContain('button#flt-active (showActive): filter "orders" where row.priority is not in ["archived"]');

		const orders = [
			{ id: 'o1', title: 'Emergency restock', priority: 'urgent' },
			{ id: 'o2', title: 'Old invoice', priority: 'archived' }
		];
		expect(verifyRenderedFilterEffect('Emergency restock', orders, rules[1])).toEqual([]);
		expect(verifyRenderedFilterEffect('Emergency restock\nOld invoice', orders, rules[2])[0]).toContain('Old invoice');
	});

	it('never skips silently when a local filter has no rule, collection is missing, or planPath is unreadable/broken', () => {
		const unknownFilterPlan = {
			target: 'OrdersPage',
			bindings: [
				{ kind: 'field', selector: 'ul', component: TASKS_PAGE, prop: 'tasks', factory: 'ReadTasks', step: 'tasks' },
				{ kind: 'action', selector: 'button#pg-filter-urgent', component: TASKS_PAGE, prop: 'filterUrgent', factory: 'ui-local', step: 'filter' }
			],
			states: [{ name: 'populated', fixtureProps: { [TASKS_PAGE]: { tasks: [{ id: '1', status: 'blocked' }] } } }]
		};
		expect(planFilterRuleIssues(unknownFilterPlan)).toEqual([
			'filter filterUrgent (button#pg-filter-urgent) has no allowed values'
		]);

		const noCollectionPlan = {
			target: 'HubTasksPage',
			bindings: [
				{ kind: 'action', selector: 'button#pg-filter-blocked', component: TASKS_PAGE, prop: 'filterBlocked', factory: 'ui-local', step: 'filter' }
			],
			states: []
		};
		expect(planFilterRuleIssues(noCollectionPlan)).toEqual([
			'filter filterBlocked (button#pg-filter-blocked) has no allowed values'
		]);

		const dir = mkdtempSync(join(tmpdir(), 'filter-rules-test-'));
		try {
			expect(() => loadApprovedFilterRules(dir, undefined, 'missing-plan.json')).toThrow(/missing plan file/);
			writeFileSync(join(dir, 'broken.json'), '{not-json');
			expect(() => loadApprovedFilterRules(dir, undefined, 'broken.json')).toThrow(/invalid JSON/);
			writeFileSync(join(dir, 'unmapped.json'), JSON.stringify(unknownFilterPlan));
			expect(() => loadApprovedFilterRules(dir, undefined, 'unmapped.json')).toThrow(/has no allowed values/);
			writeFileSync(join(dir, 'plan.json'), JSON.stringify({ schemaVersion: 1, name: 'Tasks', uiWiring: TASKS_063441_PLAN }));
			const loaded = loadApprovedFilterRules(dir, undefined, 'plan.json');
			expect(loaded.map((r) => r.actionProp)).toEqual(['filterAll', 'filterInProgress', 'filterBlocked', 'filterDone']);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('orders every filter button for sweep with narrowing filters first and All last', () => {
		const rules = resolvePlanFilterRules(TASKS_063441_PLAN);
		const ordered = orderFilterRulesForSweep(rules);
		expect(ordered.map((r) => r.actionProp)).toEqual([
			'filterInProgress',
			'filterBlocked',
			'filterDone',
			'filterAll'
		]);
	});

	it('Tasks 063441/resume-064456 regression: required page content counts only rows matching the active filter (0 -> empty message), while unfiltered states still reject missing cards', () => {
		const rules = resolvePlanFilterRules(TASKS_063441_PLAN);
		const props = TASKS_063441_PLAN.states[0].fixtureProps![TASKS_PAGE];
		const blockedRule = rules.find((r) => r.selector === 'button#pg-filter-blocked')!;
		const doneRule = rules.find((r) => r.selector === 'button#pg-filter-done')!;

		// Unfiltered populated state still expects BOTH cards and rejects a truly missing card.
		const popExpected = requirementsFromFixture(props);
		expect(popExpected.rows.map((r) => r.title)).toEqual([
			'Restore workspace bridge',
			'Check tablet layout'
		]);
		expect(collectMissingPageContent('Tasks\nRestore workspace bridge', props)).toEqual([
			'"Check tablet layout"'
		]);

		// Filtered state (filterBlocked / blocked) expects ONLY the 1 matching card.
		const blockedExpected = requirementsFromFixture(props, blockedRule);
		expect(blockedExpected.rows.map((r) => r.title)).toEqual(['Restore workspace bridge']);
		expect(collectMissingPageContent('Tasks\nRestore workspace bridge', props, [], blockedRule)).toEqual([]);
		// Truly missing card in filtered state is still rejected.
		expect(collectMissingPageContent('Tasks\nNothing here', props, [], blockedRule)).toEqual([
			'"Restore workspace bridge"'
		]);

		// Filtered state with 0 matching rows (filterDone) expects 0 cards + empty message.
		const doneExpected = requirementsFromFixture(props, doneRule);
		expect(doneExpected.rows).toEqual([]);
		expect(doneExpected.emptyText).toBe('No done tasks');
		expect(collectMissingPageContent('Tasks\nNo done tasks', props, [], doneRule)).toEqual([]);
		expect(collectMissingPageContent('Tasks\n', props, [], doneRule)).toEqual(['"No done tasks"']);
	});

	it('resolves filterRules locally from in-memory approvedPlan and forwards them over transport without reading planPath on tester', () => {
		const rules = resolveFilterRulesFromPlan({ schemaVersion: 1, name: 'Tasks', uiWiring: TASKS_063441_PLAN });
		expect(rules?.map((r) => r.actionProp)).toEqual([
			'filterAll',
			'filterInProgress',
			'filterBlocked',
			'filterDone'
		]);

		// Page without local filters resolves to empty array (no error)
		const noFilterRules = resolveFilterRulesFromPlan({
			schemaVersion: 1,
			name: 'ProjectComponentDetail',
			uiWiring: { target: 'ProjectComponentDetail', bindings: [], states: [] }
		});
		expect(noFilterRules).toEqual([]);

		// Transport bag forwards filterRules verbatim
		const transport = uiPartTransportInputFromBag(
			{
				planCommit: 'a'.repeat(40),
				planSha256: 'b'.repeat(64),
				'prepared-targets': [],
				'judge-rows': [],
				'ui-part-code': '{}',
				'module-test-result': {},
				filterRules: rules
			},
			{ part: 'HubTasksPage', target: TASKS_PAGE }
		);
		expect(transport.filterRules).toEqual(rules);

		// Vault rows use taskLabel (not title/id) as their visible label
		const vaultRows = [
			{ id: 'vault-request-1', taskLabel: 'Approve vault access for release build', status: 'pending' },
			{ id: 'vault-request-3', taskLabel: 'Approve vault access for deploy keys', status: 'approved' }
		];
		const historyRule: UiFilterRule = {
			selector: 'button#pg-history',
			actionProp: 'history',
			collectionProp: 'requests',
			matchField: 'status',
			allowedValues: { notIn: ['pending'] }
		};
		expect(verifyRenderedFilterEffect('Vault\nApprove vault access for deploy keys', vaultRows, historyRule)).toEqual([]);

		// Regression for Tasks resume-081017: testerBag MUST preserve filterRules resolved from approvedPlan for run-test-factory
		const bag = testerBag(
			{
				approvedPlan: { schemaVersion: 1, name: 'Tasks', uiWiring: TASKS_063441_PLAN },
				planCommit: 'a'.repeat(40)
			},
			'b'.repeat(64)
		);
		expect((bag.filterRules as UiFilterRule[]).map((r) => r.actionProp)).toEqual([
			'filterAll',
			'filterInProgress',
			'filterBlocked',
			'filterDone'
		]);

		// Unified active filter resolution: reach > initialStatus > explicit initial: true (Vault names pending; missing initial without All = COMMAND_FAULT)
		expect(matchFilterRuleForState(rules!, undefined, { initialStatus: 'blocked' })?.actionProp).toBe('filterBlocked');
		expect(matchFilterRuleForState(rules!, undefined, { initialStatus: 'all' })).toBeUndefined();
		const vaultRulesExplicit: UiFilterRule[] = [
			{ selector: 'button#pg-pending', actionProp: 'pending', collectionProp: 'requests', matchField: 'status', allowedValues: ['pending'], initial: true },
			historyRule
		];
		expect(matchFilterRuleForState(vaultRulesExplicit, undefined, {})?.actionProp).toBe('pending');
		expect(matchFilterRuleForState(vaultRulesExplicit, { clicks: [{ selector: 'button#pg-history' }] }, {})?.actionProp).toBe('history');
		// Vault plan derivation explicitly marks pending as initial: true
		const vaultDerived = resolvePlanFilterRules({
			target: 'HubVaultPage',
			bindings: [
				{ kind: 'field', selector: 'ul.ny-grid', component: 'packages/reports/src/built/pages/HubVaultPage.svelte', prop: 'requests', factory: 'ReadVault', step: 'requests' },
				{ kind: 'action', selector: 'button#pg-pending', component: 'packages/reports/src/built/pages/HubVaultPage.svelte', prop: 'pending', factory: 'ui-local', step: 'pending' },
				{ kind: 'action', selector: 'button#pg-history', component: 'packages/reports/src/built/pages/HubVaultPage.svelte', prop: 'history', factory: 'ui-local', step: 'history' }
			],
			states: [{ name: 'populated', fixtureProps: { 'packages/reports/src/built/pages/HubVaultPage.svelte': { requests: [{ id: 'v1', taskLabel: 'Key', status: 'pending' }] } } }]
		});
		expect(vaultDerived.find((r) => r.actionProp === 'pending')?.initial).toBe(true);
		// Missing initial filter when no All (*) rule exists throws COMMAND_FAULT (no guessing)
		const uninitialRules: UiFilterRule[] = [
			{ selector: 'button#pg-pending', actionProp: 'pending', collectionProp: 'requests', matchField: 'status', allowedValues: ['pending'] },
			historyRule
		];
		expect(() => matchFilterRuleForState(uninitialRules, undefined, {})).toThrow(/COMMAND_FAULT:/);

		// Missing filterRules on a page with filter buttons is a loud COMMAND_FAULT (never recoded, stops immediately)
		const cmdFault = 'COMMAND_FAULT: Page "HubTasksPage" renders local filter control(s) without filterRules';
		expect(classifyVisualRepairFailure(cmdFault).kind).toBe('transport-retry');
		expect(DETERMINISTIC_STOP_RE.test(cmdFault)).toBe(true);
	});
});
