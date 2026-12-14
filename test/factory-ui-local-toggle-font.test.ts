import { expect, test } from 'vitest';
import {
	planLocalToggleAndFontIssues,
	uiLocalToggleAndFontIssues,
	type TogglePlanLike
} from '../src/commands/development-tooling/factory-command/uiWiringLocalToggleFont';

const PLAN_CARD_PATH = 'packages/reports/src/built/components/PlanCard.svelte';
const PLANS_PAGE_PATH = 'packages/reports/src/built/pages/HubPlansPage.svelte';

const PLANS_PLAN: TogglePlanLike = {
	bindings: [
		{ kind: 'field', component: PLANS_PAGE_PATH, prop: 'plans', factory: 'ReadPlans' },
		{ kind: 'field', component: PLAN_CARD_PATH, prop: 'plan', factory: 'ReadPlans' },
		{ kind: 'action', component: PLAN_CARD_PATH, prop: 'toggleSteps', factory: 'ui-local' }
	]
};

test('bad case Plans 013933: refuses empty toggleSteps without $state/aria-expanded/aria-controls and generic font-family: sans-serif', () => {
	const badPage = `<script lang="ts">let { plans = [] } = $props();</script>
<main class="ny">{#each plans as row (row.id)}<PlanCard plan={row} />{/each}</main>
<style>main.ny { font-family: sans-serif; color: var(--hx-color-text); }</style>`;

	const badCard = `<script lang="ts">let { plan = {}, toggleSteps = () => {} } = $props();</script>
<article><p>{plan.title}</p><button type="button" data-action="toggleSteps" onclick={toggleSteps}>Open steps</button></article>
<style>article { font-family: sans-serif; } button { font-family: -apple-system, sans-serif; }</style>`;

	const bundle = JSON.stringify({
		files: [
			{ path: PLANS_PAGE_PATH, content: badPage },
			{ path: PLAN_CARD_PATH, content: badCard }
		]
	});
	const issues = uiLocalToggleAndFontIssues(PLANS_PLAN, bundle);
	expect(issues.some((i) => i.includes('PlanCard.svelte') && i.includes('toggleSteps') && i.includes('$state'))).toBe(true);
	expect(issues.some((i) => i.includes('HubPlansPage.svelte') && i.includes('font-family ("sans-serif")'))).toBe(true);
	expect(issues.some((i) => i.includes('PlanCard.svelte') && i.includes('font-family ("sans-serif")'))).toBe(true);
	expect(issues.some((i) => i.includes('PlanCard.svelte') && i.includes('-apple-system'))).toBe(true);
});

test('good case: local $state + aria-expanded + aria-controls + rendered plan.steps and inherit / var(--hx-font-*) tokens pass', () => {
	const goodPage = `<script lang="ts">let { plans = [] } = $props();</script>
<main class="ny">{#each plans as row (row.id)}<PlanCard plan={row} />{/each}</main>
<style>main.ny { font-family: inherit; } code { font-family: var(--hx-font-mono); }</style>`;

	const goodCard = `<script lang="ts">
let { plan = {} } = $props();
let open = $state(false);
</script>
<article>
  <p>{plan.title}</p>
  <button type="button" data-action="toggleSteps" aria-expanded={open} aria-controls="steps-1" onclick={() => (open = !open)}>Open steps</button>
  {#if open}
    <div id="steps-1">
      {#if plan.steps?.length}
        <ul>{#each plan.steps as step (step.id)}<li>{step.title}</li>{/each}</ul>
      {:else}
        <p>No steps recorded yet.</p>
      {/if}
    </div>
  {/if}
</article>
<style>article { font-family: var(--hx-font-sans); } button { font-family: inherit; }</style>`;

	const bundle = JSON.stringify({
		files: [
			{ path: PLANS_PAGE_PATH, content: goodPage },
			{ path: PLAN_CARD_PATH, content: goodCard }
		]
	});
	expect(uiLocalToggleAndFontIssues(PLANS_PLAN, bundle)).toEqual([]);
});

test('plan check rejects bare generic font-family: sans-serif in design CSS and allows inherit / var(--hx-font-*)', () => {
	expect(
		planLocalToggleAndFontIssues({
			bindings: [],
			design: [{ viewport: 'desktop', css: 'main { font-family: sans-serif; }' }]
		})
	).toHaveLength(1);

	expect(
		planLocalToggleAndFontIssues({
			bindings: [],
			design: [{ viewport: 'desktop', css: 'main { font-family: inherit; } code { font-family: var(--hx-font-mono); }' }]
		})
	).toEqual([]);
});

test('bad case Agents 014319 & Scheduled 014319: refuses bare onclick={openChat} on id-requiring OpenAgentChat and static aria-pressed filters', () => {
	const agentsPagePath = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
	const agentCardPath = 'packages/reports/src/built/components/AgentCard.svelte';
	const agentsPlan: TogglePlanLike = {
		bindings: [
			{ kind: 'field', component: agentsPagePath, prop: 'agents', factory: 'ReadAgents' },
			{ kind: 'field', component: agentCardPath, prop: 'agent', factory: 'ReadAgents' },
			{ kind: 'action', component: agentCardPath, prop: 'openChat', factory: 'OpenAgentChat', step: 'open-agent-chat' }
		]
	};
	const badAgentsPage = `<script lang="ts">let { agents = [], openChat = () => {} } = $props();</script>
<main>{#each agents as row (row.id)}<AgentCard agent={row} openChat={openChat} />{/each}</main>`;
	const badAgentCard = `<script lang="ts">let { agent = {}, openChat = () => {} } = $props();</script>
<article><button type="button" data-action="openChat" onclick={openChat}>Open chat</button></article>`;

	const badAgentsIssues = uiLocalToggleAndFontIssues(
		agentsPlan,
		JSON.stringify({ files: [{ path: agentsPagePath, content: badAgentsPage }, { path: agentCardPath, content: badAgentCard }] }),
		process.cwd()
	);
	expect(badAgentsIssues.some((i) => i.includes('Action "openChat" (OpenAgentChat) requires an id input'))).toBe(true);

	// Good: card passes record onclick={() => openChat(agent)}
	const goodAgentCard = `<script lang="ts">let { agent = {}, openChat = () => {} } = $props();</script>
<article><button type="button" data-action="openChat" onclick={() => openChat(agent)}>Open chat</button></article>`;
	expect(
		uiLocalToggleAndFontIssues(
			agentsPlan,
			JSON.stringify({ files: [{ path: agentsPagePath, content: badAgentsPage }, { path: agentCardPath, content: goodAgentCard }] }),
			process.cwd()
		)
	).toEqual([]);

	// Bad Scheduled 014319: static aria-pressed="true"/"false"
	const schedPagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
	const badSchedPage = `<script lang="ts">let { scheduled = [], all = () => {}, tracker = () => {}, claude = () => {} } = $props();</script>
<main><button aria-pressed="true" onclick={all}>All</button><button aria-pressed="false" onclick={tracker}>Tracker</button><button aria-pressed="false" onclick={claude}>Claude</button></main>`;
	const schedIssues = uiLocalToggleAndFontIssues(
		{ bindings: [] },
		JSON.stringify({ files: [{ path: schedPagePath, content: badSchedPage }] }),
		process.cwd()
	);
	expect(schedIssues.some((i) => i.includes('hardcode static aria-pressed'))).toBe(true);

	// Good Scheduled: dynamic aria-pressed={activeFilter === '...'}
	const goodSchedPage = `<script lang="ts">let { scheduled = [], activeFilter = 'all', all = () => {}, tracker = () => {}, claude = () => {} } = $props();</script>
<main><button aria-pressed={activeFilter === 'all'} onclick={all}>All</button><button aria-pressed={activeFilter === 'tracker'} onclick={tracker}>Tracker</button><button aria-pressed={activeFilter === 'claude'} onclick={claude}>Claude</button></main>`;
	expect(
		uiLocalToggleAndFontIssues(
			{ bindings: [] },
			JSON.stringify({ files: [{ path: schedPagePath, content: goodSchedPage }] }),
			process.cwd()
		)
	).toEqual([]);
});
