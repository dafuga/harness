import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	canonicalComponentPath,
	compositionIssues,
	compositionPromptText,
	compositionSourceIssues,
	compositionSpecFor,
	isCompositionTarget,
	type CompositionBindingRow
} from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const row = (component: string, prop: string): CompositionBindingRow => ({
	kind: 'field',
	selector: 'h1',
	label: prop,
	component,
	prop,
	factory: 'AgentsFactory',
	step: 'load-agents',
	port: prop
});
const page = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
const heading = 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
const agentCard = 'packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte';
const monolithRows = [row(page, 'title'), row(page, 'agentName')];
const composedRows = [row(heading, 'title'), row(agentCard, 'agent'), row(page, 'summary')];

test('composition spec covers every Hub page with reuse-first catalog components', () => {
	const expected: Record<string, string[]> = {
		HubTasksPage: ['SectionHeading', 'HubHomeBoardCards'],
		HubProjectsPage: ['SectionHeading', 'HubHomeProjectCard'],
		HubPlansPage: ['SectionHeading', 'HubHomePlans'],
		HubAgentsPage: ['SectionHeading', 'HubAgentCard'],
		HubScheduledPage: ['SectionHeading', 'CardFrame'],
		HubVaultPage: ['SectionHeading', 'CardFrame'],
		HubProjectDetailPage: ['SectionHeading', 'CardFrame'],
		HubTaskDetailPage: ['SectionHeading', 'CardFrame'],
		HubSettingsPage: ['SectionHeading', 'CardFrame'],
		HubRemindersPage: ['SectionHeading', 'ReminderGroupCard'],
		HubNeedsYouAnswerPage: ['SectionHeading', 'HubHomeChoices'],
		HubNeedsYouListPage: ['SectionHeading', 'CardFrame']
	};
	for (const [target, names] of Object.entries(expected)) {
		expect(isCompositionTarget(target), target).toBe(true);
		expect(
			compositionSpecFor(target)?.required.map((r) => r.name),
			target
		).toEqual(names);
	}
	expect(isCompositionTarget('Cart')).toBe(false);
	expect(compositionSpecFor('Cart')).toBeUndefined();
	expect(compositionSpecFor('HubHomePage')).toBeUndefined();
	// Bare sample names without Hub/Page markers are generic fixtures.
	expect(compositionSpecFor('TaskDetail')).toBeUndefined();
	expect(compositionSpecFor('HubTaskDetailPage')?.page).toBe('HubTaskDetailPage');
});

test('monolith plan bindings are rejected; composed bindings pass', () => {
	const issues = compositionIssues('HubAgentsPage', monolithRows).join('\n');
	expect(issues).toMatch(/must compose/);
	expect(issues).toContain('SectionHeading');
	expect(issues).toContain('HubAgentCard');
	expect(issues).toMatch(/monolith/);
	expect(compositionIssues('HubAgentsPage', composedRows)).toEqual([]);
	expect(compositionIssues('Cart', monolithRows)).toEqual([]);
	expect(compositionIssues('HubAgentsPage', [])).toEqual([]);
});

test('both built locations are accepted for shared primitives', () => {
	const hubRows = [
		row('packages/hub/src/built/components/shared-primitives/SectionHeading.svelte', 'title'),
		row(agentCard, 'agent')
	];
	expect(compositionIssues('HubAgentsPage', hubRows)).toEqual([]);
	expect(canonicalComponentPath('packages/hub/src/built/pages/HubAgentsPage.svelte')).toBe(
		'packages/reports/src/built/pages/HubAgentsPage.svelte'
	);
});

test('build prompt requires composition for Hub pages only', () => {
	const text = compositionPromptText('HubAgentsPage');
	expect(text).toContain('Hub page composition');
	expect(text).toContain('SectionHeading');
	expect(text).toContain('HubAgentCard');
	expect(text).toMatch(/monolith/);
	expect(compositionPromptText('Cart')).toBe('');
});

test('monolith bundle source is rejected; composed bundle passes', () => {
	expect(compositionSourceIssues('HubAgentsPage', [page]).join('\n')).toMatch(/monolith/);
	expect(compositionSourceIssues('HubAgentsPage', [page, heading, agentCard])).toEqual([]);
	expect(compositionSourceIssues('Cart', [page])).toEqual([]);
});

test('planUi records monolith rejection and buildInstructions carry the composition prompt', async () => {
	await withTempRepo(async (repo) => {
		const states = uiStates.map((name) => ({ name, when: 'x ' + name, shows: 'Show x' }));
		const inventory = [
			{ kind: 'field' as const, selector: 'h1', label: 'title' },
			{ kind: 'field' as const, selector: 'p', label: 'agentName' }
		];
		const plan = planUi(repo.root, 'HubAgentsPage', inventory, {
			bindings: monolithRows,
			states
		});
		expect(plan.issues.join('\n')).toMatch(/must compose[\s\S]*monolith/);
		for (const draft of [false, true]) {
			expect(buildInstructions(plan, draft), `draft=${draft}`).toContain('Hub page composition');
			expect(buildInstructions(plan, draft)).toContain('HubAgentCard');
		}
		const composed = planUi(repo.root, 'HubAgentsPage', inventory, {
			bindings: composedRows,
			states
		});
		expect(composed.issues.some((i) => i.includes('must compose'))).toBe(false);
		expect(buildInstructions(composed, false)).toContain('Hub page composition');
	});
});

test('verifyUi rejects a monolith bundle for a Hub page', () => {
	const bindings = [
		{
			...row(page, 'title'),
			module: 'm',
			moduleSha256: null,
			definitionSha256: null
		}
	];
	const plan = {
		version: 1 as const,
		target: 'HubAgentsPage',
		inventory: [],
		bindings,
		states: [],
		issues: []
	};
	const source = `<script lang="ts">import type { HubAgentsPageProps } from './HubAgentsPage.types';let {title}: HubAgentsPageProps = $props();</script><h1 data-field="title">{title}</h1>`;
	const code = JSON.stringify({ files: [{ path: page, content: source }] });
	expect(verifyUi(plan as never, code).join('\n')).toMatch(/monolith/);
	expect(repoRoot).toContain('');
});
