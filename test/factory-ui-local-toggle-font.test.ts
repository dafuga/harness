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
