import { expect, test } from 'vitest';
import { compile } from 'svelte/compiler';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { uiLocalToggleAndFontIssues } from '../src/commands/development-tooling/factory-command/uiWiringLocalToggleFont';
import { semanticPropBase } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

function runWholeLocalChain(plan: z.infer<typeof wiring>, files: Array<{ path: string; content: string }>) {
	for (const f of files) {
		if (f.path.endsWith('.svelte')) {
			const compiled = compile(f.content, { filename: f.path, runes: true });
			expect(compiled.js.code.length, `Svelte compile ${f.path}`).toBeGreaterThan(0);
		}
	}
	const bundle = JSON.stringify({ files });
	const verifyIssues = verifyUi(plan, bundle);
	const toggleFontIssues = uiLocalToggleAndFontIssues(plan, bundle, process.cwd());
	return [...verifyIssues, ...toggleFontIssues];
}

function binding(
	kind: 'action' | 'field' | 'route',
	component: string,
	prop: string,
	factory: string,
	step: string,
	extra: { selector?: string; route?: string; apiRequest?: string } = {}
) {
	return {
		kind,
		selector: extra.selector ?? (kind === 'route' ? 'a' : kind === 'action' ? 'button' : 'main'),
		label: prop,
		component,
		prop,
		factory,
		step,
		port: kind === 'route' ? 'navigate' : prop,
		...(extra.route ? { route: extra.route } : {}),
		apiRequest: extra.apiRequest ?? 'local only',
		module: 'src/f.ts',
		moduleSha256: null,
		definitionSha256: null
	};
}

const PAGE_HEADING_PATH = 'packages/reports/src/built/components/PageHeading.svelte';
const PAGE_HEADING_SRC = `<script lang="ts">
let { title = '' }: { title?: string } = $props();
</script>
<header><h1 data-field="title">{title}</h1></header>
<style>header { font-family: inherit; }</style>`;

test('pattern 1: list with card action (Agents + AgentCard onclick={() => openChat(agent)}) passes whole chain', () => {
	const pagePath = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
	const cardPath = 'packages/reports/src/built/components/AgentCard.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'HubAgentsPage',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', PAGE_HEADING_PATH, 'title', 'ui-local', 'title', { selector: 'h1' }),
			binding('field', pagePath, 'agents', 'ReadAgents', 'read-agents', { selector: 'ul.ny-grid', apiRequest: 'GET /api/agents' }),
			binding('field', cardPath, 'agent', 'ReadAgents', 'read-agents', { selector: 'article', apiRequest: 'GET /api/agents' }),
			binding('action', cardPath, 'openChat', 'OpenAgentChat', 'open-agent-chat', { selector: 'button', apiRequest: 'POST /api/agent-chat' })
		],
		components: [
			{ component: PAGE_HEADING_PATH, actions: [], fields: ['title -> ui-local.title'], missingFactories: [] },
			{ component: pagePath, actions: [], fields: ['agents -> ReadAgents.read-agents'], missingFactories: [] },
			{ component: cardPath, actions: ['openChat -> OpenAgentChat.open-agent-chat'], fields: ['agent -> ReadAgents.read-agents'], missingFactories: [] }
		],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Agents' }],
		issues: []
	};
	const pageSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import AgentCard from '../components/AgentCard.svelte';
let { title = '', agents = [], openChat = () => {} }: { title?: string; agents: { id: string; name: string }[]; openChat?: (a: { id: string; name: string }) => void } = $props();
</script>
<main><PageHeading title={title} /><ul class="ny-grid" data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} openChat={openChat} /></li>{/each}</ul></main>
<style>main { font-family: inherit; }</style>`;
	const cardSrc = `<script lang="ts">
let { agent = {}, openChat = () => {} }: { agent: { id?: string; name?: string }; openChat?: (a: { id?: string; name?: string }) => void } = $props();
</script>
<article data-field="agent"><h2>{agent.name}</h2><button type="button" data-action="openChat" onclick={() => openChat(agent)}>Open chat</button></article>
<style>article { font-family: var(--hx-font-sans); }</style>`;
	expect(runWholeLocalChain(plan, [{ path: PAGE_HEADING_PATH, content: PAGE_HEADING_SRC }, { path: pagePath, content: pageSrc }, { path: cardPath, content: cardSrc }])).toEqual([]);
});

test('pattern 2: local toggle (Plans + PlanCard attempt 2 with let stepsOpen = $state(false)) passes whole chain', () => {
	const pagePath = 'packages/reports/src/built/pages/HubPlansPage.svelte';
	const cardPath = 'packages/reports/src/built/components/PlanCard.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'HubPlansPage',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', PAGE_HEADING_PATH, 'title', 'ui-local', 'title', { selector: 'h1' }),
			binding('field', pagePath, 'plans', 'ReadPlans', 'read-plans', { selector: 'ul.ny-grid', apiRequest: 'GET /api/plans' }),
			binding('field', cardPath, 'plan', 'ReadPlans', 'read-plans', { selector: 'article', apiRequest: 'GET /api/plans' }),
			binding('action', cardPath, 'toggleSteps', 'ui-local', 'toggle-steps', { selector: 'button' })
		],
		components: [
			{ component: PAGE_HEADING_PATH, actions: [], fields: ['title -> ui-local.title'], missingFactories: [] },
			{ component: pagePath, actions: [], fields: ['plans -> ReadPlans.read-plans'], missingFactories: [] },
			{ component: cardPath, actions: ['toggleSteps -> ui-local.toggle-steps'], fields: ['plan -> ReadPlans.read-plans'], missingFactories: [] }
		],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Plans' }],
		issues: []
	};
	const pageSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import PlanCard from '../components/PlanCard.svelte';
let { title = '', plans = [] }: { title?: string; plans: { id: string; title: string; steps?: string[] }[] } = $props();
</script>
<main><PageHeading title={title} /><ul class="ny-grid" data-field="plans">{#each plans as row (row.id)}<li><PlanCard plan={row} /></li>{/each}</ul></main>
<style>main { font-family: inherit; }</style>`;
	const cardSrc = `<script lang="ts">
let { plan = {}, toggleSteps = () => {} }: { plan: { id?: string; title?: string; steps?: string[] }; toggleSteps?: () => void } = $props();
let stepsOpen = $state(false);
</script>
<article data-field="plan">
  <h2>{plan.title}</h2>
  <button type="button" data-action="toggleSteps" aria-expanded={stepsOpen} aria-controls="plan-steps" onclick={() => { stepsOpen = !stepsOpen; toggleSteps(); }}>Open steps</button>
  {#if stepsOpen}<div id="plan-steps">{#if plan.steps?.length}<ul>{#each plan.steps as step (step)}<li>{step}</li>{/each}</ul>{:else}<p>No steps yet.</p>{/if}</div>{/if}
</article>
<style>article { font-family: var(--hx-font-sans); }</style>`;
	expect(runWholeLocalChain(plan, [{ path: PAGE_HEADING_PATH, content: PAGE_HEADING_SRC }, { path: pagePath, content: pageSrc }, { path: cardPath, content: cardSrc }])).toEqual([]);
});

test('pattern 3: filter page (Scheduled with let activeFilter = $state("all") + dynamic aria-pressed) passes whole chain', () => {
	const pagePath = 'src/pages/MatrixScheduledPage.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'MatrixScheduledPage',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', pagePath, 'scheduled', 'ReadScheduled', 'read-scheduled', { selector: 'ul', apiRequest: 'GET /api/scheduled' }),
			binding('action', pagePath, 'all', 'ReadScheduled', 'read-scheduled', { selector: 'button#all', apiRequest: 'GET /api/scheduled' }),
			binding('action', pagePath, 'tracker', 'ReadScheduled', 'read-scheduled', { selector: 'button#tracker', apiRequest: 'GET /api/scheduled' })
		],
		components: [{ component: pagePath, actions: ['all -> ReadScheduled.read-scheduled', 'tracker -> ReadScheduled.read-scheduled'], fields: ['scheduled -> ReadScheduled.read-scheduled'], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Scheduled' }],
		issues: []
	};
	const pageSrc = `<script lang="ts">
let { scheduled = [], all = () => {}, tracker = () => {} }: { scheduled: { id: string; name: string }[]; all?: () => void; tracker?: () => void } = $props();
let activeFilter = $state('all');
</script>
<main>
  <button id="all" type="button" data-action="all" aria-pressed={activeFilter === 'all'} onclick={() => { activeFilter = 'all'; all(); }}>All</button>
  <button id="tracker" type="button" data-action="tracker" aria-pressed={activeFilter === 'tracker'} onclick={() => { activeFilter = 'tracker'; tracker(); }}>Tracker</button>
  <ul data-field="scheduled">{#each scheduled as row (row.id)}<li>{row.name}</li>{/each}</ul>
</main>
<style>main { font-family: inherit; }</style>`;
	expect(runWholeLocalChain(plan, [{ path: pagePath, content: pageSrc }])).toEqual([]);
});

test('pattern 4: detail page with route params + planned nav + label/value dl passes whole chain', () => {
	const pagePath = 'src/pages/MatrixProjectDetail.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'MatrixProjectDetail',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', pagePath, 'project', 'ReadProject', 'read-project', { selector: 'main', apiRequest: 'GET /api/projects/:projectId' }),
			binding('route', pagePath, 'projects', 'route', '/projects', { selector: 'nav.ex-crumb a:nth-of-type(1)', route: '/projects' }),
			binding('route', pagePath, 'exploreParts', 'route', '/projects/:id/parts', { selector: 'a#pg-parts', route: '/projects/:id/parts' })
		],
		components: [{ component: pagePath, actions: [], fields: ['project -> ReadProject.read-project'], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Project detail' }],
		issues: []
	};
	const pageSrc = `<script lang="ts">
let { project = null }: { project: { id: string; name: string; sourceRepository: string; collaborationCommit: string } | null } = $props();
</script>
<main data-field="project">
  <nav class="ex-crumb" aria-label="Breadcrumb"><a href="/projects">Projects</a></nav>
  {#if project}
    <dl><dt>Repository</dt><dd>{project.sourceRepository}</dd><dt>Commit</dt><dd class="mono">{project.collaborationCommit}</dd></dl>
    <a id="pg-parts" href={\`/projects/\${encodeURIComponent(project.id)}/parts\`}>Explore parts</a>
  {:else}
    <p>No project found.</p>
  {/if}
</main>
<style>main { font-family: inherit; } dl { display: grid; grid-template-columns: minmax(0, 1fr); } dd { margin: 0; } .mono { font-family: var(--hx-font-mono); }</style>`;
	expect(runWholeLocalChain(plan, [{ path: pagePath, content: pageSrc }])).toEqual([]);
});

test('pattern 5: form with selection and confirm passes whole chain', () => {
	const pagePath = 'src/pages/MatrixAnswerForm.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'MatrixAnswerForm',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', pagePath, 'ask', 'ReadNeedsYou', 'read-needs-you', { selector: 'main', apiRequest: 'GET /api/needs-you/:itemId' }),
			binding('action', pagePath, 'selectOption', 'ui-local', 'select-option', { selector: 'button.option' }),
			binding('action', pagePath, 'confirm', 'AnswerNeedsYou', 'answer-needs-you', { selector: 'button.confirm', apiRequest: 'POST /api/needs-you/:itemId/answer' })
		],
		components: [{ component: pagePath, actions: ['selectOption -> ui-local.select-option', 'confirm -> AnswerNeedsYou.answer-needs-you'], fields: ['ask -> ReadNeedsYou.read-needs-you'], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Question' }],
		issues: []
	};
	const pageSrc = `<script lang="ts">
let { ask = {}, selectOption = () => {}, confirm = () => {} }: { ask: { id?: string; question?: string; options?: string[] }; selectOption?: (o: string) => void; confirm?: (v: { id?: string; answer?: string }) => void } = $props();
let selectedOption = $state('');
</script>
<main data-field="ask">
  <h1>{ask.question}</h1>
  {#each ask.options ?? [] as option (option)}
    <button type="button" class="option" class:is-selected={selectedOption === option} data-action="selectOption" onclick={() => { selectedOption = option; selectOption(option); }}>{option}</button>
  {/each}
  <button type="button" class="confirm" data-action="confirm" onclick={() => confirm(ask)}>Confirm</button>
</main>
<style>main { font-family: inherit; }</style>`;
	expect(runWholeLocalChain(plan, [{ path: pagePath, content: pageSrc }])).toEqual([]);
});

test('pattern 6: filtered list with empty sentence and arrow callback params (Vault 015814 rejected/1 & rejected/2) passes whole chain', () => {
	const pagePath = 'packages/reports/src/built/pages/HubVaultPage.svelte';
	const cardPath = 'packages/reports/src/built/components/VaultRequestCard.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'HubVaultPage',
		kind: 'page',
		inventory: [],
		bindings: [
			binding('field', PAGE_HEADING_PATH, 'title', 'ui-local', 'title', { selector: 'h1' }),
			binding('field', pagePath, 'requests', 'ReadRequests', 'read-requests', { selector: 'ul.ny-grid', apiRequest: 'GET /api/requests' }),
			binding('action', pagePath, 'pending', 'ui-local', 'pending', { selector: 'button#pg-pending' }),
			binding('action', pagePath, 'history', 'ui-local', 'history', { selector: 'button#pg-history' }),
			binding('field', cardPath, 'request', 'ReadRequests', 'read-requests', { selector: 'article', apiRequest: 'GET /api/requests' })
		],
		components: [
			{ component: PAGE_HEADING_PATH, actions: [], fields: ['title -> ui-local.title'], missingFactories: [] },
			{ component: pagePath, actions: ['pending -> ui-local.pending', 'history -> ui-local.history'], fields: ['requests -> ReadRequests.read-requests'], missingFactories: [] },
			{ component: cardPath, actions: [], fields: ['request -> ReadRequests.read-requests'], missingFactories: [] }
		],
		states: [
			{ name: 'populated', when: 'Loaded', shows: 'Vault requests' },
			{ name: 'empty', when: 'No pending requests', shows: 'No pending requests' }
		],
		issues: []
	};
	const cardSrc = `<script lang="ts">
let { request = {} }: { request: { id?: string; title?: string; status?: string } } = $props();
</script>
<article data-field="request"><h2>{request.title}</h2><p>{request.status}</p></article>
<style>article { font-family: inherit; }</style>`;
	const makePage = (filterExpr: string) => `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import VaultRequestCard from '../components/VaultRequestCard.svelte';
let { requests = [], history = () => {}, pending = () => {} }: { requests: { id: string; title: string; status: string }[]; history?: () => void; pending?: () => void } = $props();
let activeFilter = $state('pending');
</script>
<main class="ny-page">
  <PageHeading title="Vault" />
  <div class="ny-tabs" role="group" aria-label="Vault requests view">
    <button id="pg-pending" type="button" data-action="pending" aria-pressed={activeFilter === 'pending'} onclick={() => { activeFilter = 'pending'; pending(); }}>Pending</button>
    <button id="pg-history" type="button" data-action="history" aria-pressed={activeFilter === 'history'} onclick={() => { activeFilter = 'history'; history(); }}>History</button>
  </div>
  {#if ${filterExpr}}
    {#if activeFilter === 'pending'}<p class="ny-empty">No pending requests</p>{:else}<p class="ny-empty">No request history yet</p>{/if}
  {/if}
  <ul class="ny-grid" data-field="requests">
    {#each requests as row (row.id)}
      {#if (activeFilter === 'pending' && row.status === 'pending') || (activeFilter === 'history' && row.status !== 'pending')}
        <li><VaultRequestCard request={row} /></li>
      {/if}
    {/each}
  </ul>
</main>
<style>.ny-page { font-family: inherit; }</style>`;
	// Attempt 1 form (row param), Attempt 2 form (item param), and destructured + index param
	const forms = [
		`activeFilter === 'pending' ? requests.filter((row) => row.status === 'pending').length === 0 : requests.filter((row) => row.status !== 'pending').length === 0`,
		`activeFilter === 'pending' ? requests.filter((item) => item.status === 'pending').length === 0 : requests.filter((item) => item.status !== 'pending').length === 0`,
		`requests.filter(({ status }, idx) => idx >= 0 && (activeFilter === 'pending' ? status === 'pending' : status !== 'pending')).length === 0`
	];
	for (const expr of forms) {
		expect(runWholeLocalChain(plan, [
			{ path: PAGE_HEADING_PATH, content: PAGE_HEADING_SRC },
			{ path: pagePath, content: makePage(expr) },
			{ path: cardPath, content: cardSrc }
		])).toEqual([]);
	}
	// Bad case: arrow param `item` used outside its arrow body stays refused
	const leakedPage = makePage(`requests.filter((item) => item.status === 'pending').length === 0 && item.status === 'pending'`);
	const badIssues = runWholeLocalChain(plan, [
		{ path: PAGE_HEADING_PATH, content: PAGE_HEADING_SRC },
		{ path: pagePath, content: leakedPage },
		{ path: cardPath, content: cardSrc }
	]);
	expect(badIssues.some((i) => i.includes('Undeclared identifier item'))).toBe(true);
});

test('refuses arbitrary $state on a page whose plan has no toggle, filter, or selection', () => {
	const pagePath = 'src/pages/MatrixRemindersPage.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'MatrixRemindersPage',
		kind: 'page',
		inventory: [],
		bindings: [binding('field', pagePath, 'liveReminders', 'ReadReminders', 'read-reminders', { apiRequest: 'GET /api/reminders' })],
		components: [{ component: pagePath, actions: [], fields: ['liveReminders -> ReadReminders.read-reminders'], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Reminders' }],
		issues: []
	};
	const badSrc = `<script lang="ts">
let { liveReminders = [] }: { liveReminders: { id: string; title: string }[] } = $props();
let stepsOpen = $state(false);
</script>
<main><ul data-field="liveReminders">{#each liveReminders as r (r.id)}<li>{r.title}</li>{/each}</ul></main>`;
	const issues = runWholeLocalChain(plan, [{ path: pagePath, content: badSrc }]);
	expect(issues.some((i) => i.includes('unsupported variable declaration'))).toBe(true);
});

test('semanticPropBase turns selector-like labels into semantic prop names', () => {
	expect(semanticPropBase('button.btn.btn-cancel', 'action')).toBe('onCancel');
	expect(semanticPropBase('button.close', 'action')).toBe('onClose');
	expect(semanticPropBase('button.reset', 'action')).toBe('onReset');
	expect(semanticPropBase('button.trigger', 'action')).toBe('onTrigger');
	expect(semanticPropBase('textarea#feedback-note', 'action')).toBe('onNoteChange');
	expect(semanticPropBase('textarea#feedback-note', 'field')).toBe('note');
});

test('pattern 7: nested {#each} aliases over bound prop paths (NeedsYouList 022856 rounds 0-2, key, index, destructuring) pass; unwired data-field and unbound each fail with fix hint', () => {
	const cardPath = 'packages/reports/src/built/components/AskCard.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'AskCard',
		kind: 'component',
		inventory: [],
		bindings: [
			binding('field', cardPath, 'ask', 'ReadOpenAsks', 'read-open-asks', { apiRequest: 'GET /api/asks' })
		],
		components: [
			{ component: cardPath, actions: [], fields: ['ask -> ReadOpenAsks.read-open-asks'], missingFactories: [] }
		],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Ask card' }],
		issues: []
	};

	const goodTemplates = [
		`<article data-field="ask">
			<h2 data-field="title">{ask.title}</h2>
			{#each ask.options as option}
				{#if option.recommended}
					<p data-field="options"><span data-field="label">{option.label}</span><span data-field="effect">{option.effect}</span></p>
				{/if}
			{/each}
		</article>`,
		`<article data-field="ask">
			<h2 data-field="title">{ask.title}</h2>
			<div data-field="options">
				{#each ask.options as option, idx (option.label)}
					{#if option.recommended}
						<span data-field="label">{option.label}</span>
						<span data-field="effect">{option.effect}</span>
					{/if}
				{/each}
			</div>
		</article>`,
		`<article data-field="ask">
			{#each ask.options as { label, effect, tags }}
				<span data-field="label">{label}</span>
				<span data-field="effect">{effect}</span>
				{#each tags as tag}
					<span data-field="name">{tag.name}</span>
				{/each}
			{/each}
		</article>`
	];
	for (const tmpl of goodTemplates) {
		const src = `<script lang="ts">let { ask = {} }: { ask?: { title?: string; options?: Array<{ label: string; effect: string; recommended?: boolean; tags?: Array<{ name: string }> }> } } = $props();</script>\n${tmpl}`;
		expect(runWholeLocalChain(plan, [{ path: cardPath, content: src }])).toEqual([]);
	}

	// Bad case 1: data-field="label" does NOT render {option.label}
	const wrongFieldSrc = `<script lang="ts">let { ask = {} }: { ask?: { options?: Array<{ label: string; effect: string }> } } = $props();</script>
		<article data-field="ask">
			{#each ask.options as option (option.label)}
				<span data-field="label">{option.effect}</span>
			{/each}
		</article>`;
	const bad1 = runWholeLocalChain(plan, [{ path: cardPath, content: wrongFieldSrc }]);
	expect(
		bad1.some((i) => i.includes('Unwired field label (show {option.label} in this element or remove data-field)'))
	).toBe(true);

	// Bad case 2: {#each} over an unbound prop (not in plan bindings)
	const unboundEachSrc = `<script lang="ts">
		let { ask = {}, localItems = [] }: { ask?: { title?: string }; localItems?: Array<{ label: string }> } = $props();
	</script>
		<article data-field="ask">
			<h2>{ask.title}</h2>
			{#each localItems as item}
				<span data-field="label">{item.label}</span>
			{/each}
		</article>`;
	const bad2 = runWholeLocalChain(plan, [{ path: cardPath, content: unboundEachSrc }]);
	expect(bad2.some((i) => i.includes('Unwired field label') && i.includes('remove data-field'))).toBe(true);
});
