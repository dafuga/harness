import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveFilterRulesFromPlan } from '../src/commands/development-tooling/factory-command/factoryRunUiFilterSweep';
import {
	classifyDuplicateAlias,
	type PlanStateWithReach
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgeClassify';
import { buildStateJudgeBatchPrompt } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';
import type { UiFilterRule } from '../src/commands/development-tooling/factory-command/uiWiringFilterRules';

const TASKS_PAGE = 'packages/reports/src/built/pages/HubTasksPage.svelte';
const VAULT_PAGE = 'packages/reports/src/built/pages/HubVaultPage.svelte';
const SCHED_PAGE = 'packages/reports/src/built/pages/HubScheduledPage.svelte';

const TASKS_RULES: UiFilterRule[] = [
	{ actionProp: 'filterAll', selector: 'button#pg-filter-all', collectionProp: 'tasks', matchField: 'status', allowedValues: '*' },
	{ actionProp: 'filterBlocked', selector: 'button#pg-filter-blocked', collectionProp: 'tasks', matchField: 'status', allowedValues: ['blocked'] },
	{ actionProp: 'filterDone', selector: 'button#pg-filter-done', collectionProp: 'tasks', matchField: 'status', allowedValues: ['done', 'completed'] }
];

const VAULT_RULES: UiFilterRule[] = [
	{ actionProp: 'pending', selector: 'button#pg-pending', collectionProp: 'requests', matchField: 'status', allowedValues: ['pending'], initial: true },
	{ actionProp: 'history', selector: 'button#pg-history', collectionProp: 'requests', matchField: 'status', allowedValues: { notIn: ['pending'] } }
];

const SCHED_RULES: UiFilterRule[] = [
	{ actionProp: 'all', selector: 'button#pg-all', collectionProp: 'runs', matchField: 'source', allowedValues: '*' },
	{ actionProp: 'tracker', selector: 'button#pg-tracker', collectionProp: 'runs', matchField: 'source', allowedValues: ['tracker'] }
];

const SHA = 'b'.repeat(64);

describe('state judge same-active-filter parity (Tasks resume-082336, Vault, Scheduled, FeedbackWidget)', () => {
	it('Tasks: filterBlocked == blocked and filterAll == populated are expected-same, while blocked == populated stays builder-fault', () => {
		const rows = [
			{ id: 't1', title: 'Restore bridge', status: 'blocked' },
			{ id: 't2', title: 'Run nightly', status: 'running' }
		];
		const states: PlanStateWithReach[] = [
			{ name: 'populated', shows: 'All tasks shown', fixtureProps: { [TASKS_PAGE]: { tasks: rows, initialStatus: 'all' } } },
			{ name: 'blocked', shows: 'Only blocked task shown', fixtureProps: { [TASKS_PAGE]: { tasks: rows, initialStatus: 'blocked' } } },
			{
				name: 'filterBlocked',
				shows: 'Blocked button pressed; only blocked task shown',
				fixtureProps: { [TASKS_PAGE]: { tasks: rows, initialStatus: 'all' } },
				reach: { clicks: [{ selector: 'button#pg-filter-blocked' }] }
			},
			{
				name: 'filterAll',
				shows: 'All button pressed; all tasks shown',
				fixtureProps: { [TASKS_PAGE]: { tasks: rows, initialStatus: 'all' } },
				reach: { clicks: [{ selector: 'button#pg-filter-blocked' }, { selector: 'button#pg-filter-all' }] }
			},
			{
				name: 'filterDone',
				shows: 'No done tasks',
				fixtureProps: { [TASKS_PAGE]: { tasks: rows, initialStatus: 'all' } },
				reach: { clicks: [{ selector: 'button#pg-filter-done' }] }
			}
		];

		expect(
			classifyDuplicateAlias(
				{ part: 'HubTasksPage', state: 'filterBlocked', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/blocked/desktop' },
				states,
				{ filterRules: TASKS_RULES }
			).kind
		).toBe('expected-same');

		expect(
			classifyDuplicateAlias(
				{ part: 'HubTasksPage', state: 'filterAll', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/populated/desktop' },
				states,
				{ filterRules: TASKS_RULES }
			).kind
		).toBe('expected-same');

		expect(
			classifyDuplicateAlias(
				{ part: 'HubTasksPage', state: 'blocked', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/populated/desktop' },
				states,
				{ filterRules: TASKS_RULES }
			).kind
		).toBe('builder-fault');

		expect(
			classifyDuplicateAlias(
				{ part: 'HubTasksPage', state: 'filterDone', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/populated/desktop' },
				states,
				{ filterRules: TASKS_RULES }
			).kind
		).toBe('builder-fault');

		const prompt = buildStateJudgeBatchPrompt({
			batch: {
				batchIndex: 0,
				states: [{ part: 'HubTasksPage', state: 'filterBlocked', target: TASKS_PAGE }],
				images: [],
				duplicateAliases: [
					{ part: 'HubTasksPage', state: 'filterBlocked', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/blocked/desktop' }
				]
			},
			states,
			filterRules: TASKS_RULES
		});
		expect(prompt.toLowerCase()).not.toContain('builder fault');
		expect(prompt).toContain('[EXPECTED SAME — NOT A FAULT]');
	});

	it('Vault: pending approval (History -> Pending) == populated (default Pending) is expected-same; history == populated stays builder-fault', () => {
		const reqs = [
			{ id: 'r1', title: 'Deploy', status: 'pending' },
			{ id: 'r2', title: 'Rotate key', status: 'approved' }
		];
		const states: PlanStateWithReach[] = [
			{ name: 'populated', shows: 'Pending selected, 1 pending card', fixtureProps: { [VAULT_PAGE]: { requests: reqs } } },
			{
				name: 'pending approval',
				shows: 'Pending filter selected, pending cards shown',
				fixtureProps: { [VAULT_PAGE]: { requests: reqs } },
				reach: { clicks: [{ selector: 'button#pg-history' }, { selector: 'button#pg-pending' }] }
			},
			{
				name: 'history',
				shows: 'History filter selected, approved card shown',
				fixtureProps: { [VAULT_PAGE]: { requests: reqs } },
				reach: { clicks: [{ selector: 'button#pg-history' }] }
			}
		];

		expect(
			classifyDuplicateAlias(
				{ part: 'HubVaultPage', state: 'pending approval', viewport: 'desktop', sha256: SHA, identicalTo: 'HubVaultPage/populated/desktop' },
				states,
				{ filterRules: VAULT_RULES }
			).kind
		).toBe('expected-same');

		expect(
			classifyDuplicateAlias(
				{ part: 'HubVaultPage', state: 'history', viewport: 'desktop', sha256: SHA, identicalTo: 'HubVaultPage/populated/desktop' },
				states,
				{ filterRules: VAULT_RULES }
			).kind
		).toBe('builder-fault');
	});

	it('Scheduled: filterAll == populated is expected-same; identical shows text degrades to non-blocking plan-fault', () => {
		const runs = [{ id: 's1', name: 'Sync', source: 'tracker' }];
		const states: PlanStateWithReach[] = [
			{ name: 'populated', shows: 'All scheduled runs shown', fixtureProps: { [SCHED_PAGE]: { runs } } },
			{
				name: 'filterAll',
				shows: 'All filter active, all runs shown',
				fixtureProps: { [SCHED_PAGE]: { runs } },
				reach: { clicks: [{ selector: 'button#pg-tracker' }, { selector: 'button#pg-all' }] }
			},
			{ name: 'sameShowsA', shows: 'Same visible card layout', fixtureProps: { [SCHED_PAGE]: { runs, mode: 'a' } } },
			{ name: 'sameShowsB', shows: 'Same visible card layout', fixtureProps: { [SCHED_PAGE]: { runs, mode: 'b' } } }
		];

		expect(
			classifyDuplicateAlias(
				{ part: 'HubScheduledPage', state: 'filterAll', viewport: 'desktop', sha256: SHA, identicalTo: 'HubScheduledPage/populated/desktop' },
				states,
				{ filterRules: SCHED_RULES }
			).kind
		).toBe('expected-same');

		expect(
			classifyDuplicateAlias(
				{ part: 'HubScheduledPage', state: 'sameShowsB', viewport: 'desktop', sha256: SHA, identicalTo: 'HubScheduledPage/sameShowsA/desktop' },
				states
			).kind
		).toBe('plan-fault');
	});

	it('real pinned plans (Tasks and Vault) resolve expected-same pairs cleanly', () => {
		const indexPath = 'output/ember/opus/pins/index.json';
		if (!existsSync(indexPath)) return;
		const index = JSON.parse(readFileSync(indexPath, 'utf8')) as Record<string, { pinPath: string; planCommit: string; workDir?: string }>;
		const loadPin = (name: string) => {
			const meta = index[name];
			if (!meta || !existsSync(meta.pinPath)) return null;
			const pin = JSON.parse(readFileSync(meta.pinPath, 'utf8')) as { planPath?: string };
			if (!pin.planPath) return null;
			const raw = execFileSync('git', ['show', `${meta.planCommit}:${pin.planPath}`], {
				cwd: meta.workDir || process.cwd(),
				encoding: 'utf8',
				maxBuffer: 64 * 1024 * 1024
			});
			const parsed = JSON.parse(raw);
			return parsed.uiWiring ?? parsed;
		};

		const tasksPlan = loadPin('Tasks');
		if (tasksPlan) {
			const rules = resolveFilterRulesFromPlan(tasksPlan);
			expect(
				classifyDuplicateAlias(
					{ part: 'HubTasksPage', state: 'filterBlocked', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/blocked/desktop' },
					tasksPlan.states,
					{ filterRules: rules }
				).kind
			).toBe('expected-same');
			expect(
				classifyDuplicateAlias(
					{ part: 'HubTasksPage', state: 'filterAll', viewport: 'desktop', sha256: SHA, identicalTo: 'HubTasksPage/populated/desktop' },
					tasksPlan.states,
					{ filterRules: rules }
				).kind
			).toBe('expected-same');
		}

		const vaultPlan = loadPin('Vault');
		if (vaultPlan) {
			const rules = resolveFilterRulesFromPlan(vaultPlan);
			expect(
				classifyDuplicateAlias(
					{ part: 'HubVaultPage', state: 'pending approval', viewport: 'desktop', sha256: SHA, identicalTo: 'HubVaultPage/populated/desktop' },
					vaultPlan.states,
					{ filterRules: rules }
				).kind
			).toBe('expected-same');
		}
	});
});
