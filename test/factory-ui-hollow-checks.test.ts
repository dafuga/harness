import { expect, test } from 'vitest';
import { parse } from 'svelte/compiler';
import { checkHollowUiSource, type HollowBinding } from '../src/commands/development-tooling/factory-command/uiWiringHollowChecks';

const NEEDS_YOU_ANSWER_BINDINGS: HollowBinding[] = [
	{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', prop: 'question', factory: 'ReadOpenAsks' },
	{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', prop: 'options', factory: 'ReadOpenAsks' },
	{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', prop: 'confirm', factory: 'ReadOpenAsks' },
	{ kind: 'field', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local' }
];

const NEEDS_YOU_LIST_BINDINGS: HollowBinding[] = [
	{ kind: 'field', component: 'packages/reports/src/built/pages/HubNeedsYouListPage.svelte', prop: 'asks', factory: 'ReadOpenAsks' },
	{ kind: 'field', component: 'packages/reports/src/built/components/AskCard.svelte', prop: 'ask', factory: 'ReadOpenAsks' },
	{ kind: 'field', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local' }
];

test('bad case 012520/NeedsYouAnswer: refuses empty $props(), literal child props, hardcoded design text, and fixed is-selected', () => {
	const pageSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import AskAnswerForm from '../components/AskAnswerForm.svelte';
let {} = $props();
</script>
<main data-part="HubNeedsYouAnswerPage">
  <a id="pg-needs-you" href="/needs-you">← Needs you</a>
  <span class="ny-context-label">Harness Hub · Astra</span>
  <PageHeading title="" subtitle="" countLabel="" />
  <AskAnswerForm question="" confirm="" options={[]} />
</main>`;
	const pageIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte',
		fragment: parse(pageSrc, { modern: true }).fragment,
		declaredProps: new Set(),
		bindings: NEEDS_YOU_ANSWER_BINDINGS,
		issues: pageIssues
	});
	expect(pageIssues.some((i) => i.includes('ReadOpenAsks') && i.includes('$props()'))).toBe(true);
	expect(pageIssues.some((i) => i.includes('<AskAnswerForm>') && i.includes('"question"'))).toBe(true);
	expect(pageIssues.some((i) => i.includes('<AskAnswerForm>') && i.includes('"options"'))).toBe(true);
	expect(pageIssues.some((i) => i.includes('<AskAnswerForm>') && i.includes('"confirm"'))).toBe(true);
	expect(pageIssues.some((i) => i.includes('Harness Hub · Astra'))).toBe(true);

	const formSrc = `<script lang="ts">let { options = [] } = $props();</script>
<ul>{#each options as opt, optionIndex (opt.label)}
  <li><div class="ask-option-card" class:is-selected={optionIndex === 0}>{opt.label}</div></li>
{/each}</ul>`;
	const formIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/components/AskAnswerForm.svelte',
		fragment: parse(formSrc, { modern: true }).fragment,
		declaredProps: new Set(['options']),
		bindings: NEEDS_YOU_ANSWER_BINDINGS,
		issues: formIssues
	});
	expect(formIssues.some((i) => i.includes('is-selected') && i.includes('index 0'))).toBe(true);
});

test('bad case 012519/NeedsYouList: refuses literal object child prop and unexpanded :itemId href', () => {
	const listSrc = `<script lang="ts">
import AskCard from '../components/AskCard.svelte';
let {} = $props();
</script>
<main><AskCard ask={{ id: "", title: "" }} /></main>`;
	const listIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/pages/HubNeedsYouListPage.svelte',
		fragment: parse(listSrc, { modern: true }).fragment,
		declaredProps: new Set(),
		bindings: NEEDS_YOU_LIST_BINDINGS,
		issues: listIssues
	});
	expect(listIssues.some((i) => i.includes('ReadOpenAsks') && i.includes('$props()'))).toBe(true);
	expect(listIssues.some((i) => i.includes('<AskCard>') && i.includes('"ask"'))).toBe(true);

	const cardSrc = `<script lang="ts">let { ask } = $props();</script>
<li><h2>{ask.title}</h2><a class="ask-card-link" href="/needs-you/:itemId">Answer ask</a></li>`;
	const cardIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/components/AskCard.svelte',
		fragment: parse(cardSrc, { modern: true }).fragment,
		declaredProps: new Set(['ask']),
		bindings: NEEDS_YOU_LIST_BINDINGS,
		issues: cardIssues
	});
	expect(cardIssues.some((i) => i.includes('/needs-you/:itemId') && i.includes(':itemId'))).toBe(true);
});

test('good cases (Reminders 011430, Tasks, Vault, Agents, Plans): zero false alarms', () => {
	const goodPages = [
		{
			path: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			props: ['liveReminders'],
			bindings: [
				{ kind: 'field' as const, component: 'packages/reports/src/built/pages/HubRemindersPage.svelte', prop: 'liveReminders', factory: 'ReadReminders' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/ReminderCard.svelte', prop: 'reminder', factory: 'ReadReminders' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local' }
			],
			src: `<script lang="ts">let { liveReminders = [] } = $props();</script>
<main><PageHeading title="Reminders" subtitle="" countLabel="" />
{#if liveReminders.length}<section data-field="liveReminders">{#each liveReminders as row (row.id)}<ReminderCard reminder={row} />{/each}</section>
{:else}<p>No reminders</p>{/if}</main>`
		},
		{
			path: 'packages/reports/src/built/pages/HubTasksPage.svelte',
			props: ['tasks'],
			bindings: [
				{ kind: 'field' as const, component: 'packages/reports/src/built/pages/HubTasksPage.svelte', prop: 'tasks', factory: 'ReadTasks' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/TaskCard.svelte', prop: 'task', factory: 'ReadTasks' }
			],
			src: `<script lang="ts">let { tasks = [] } = $props();</script>
<main><PageHeading title="Tasks" /><ul>{#each tasks as row (row.id)}<TaskCard task={row} /><a href={\`/tasks/\${encodeURIComponent(row.id)}\`}>Open</a>{/each}</ul></main>`
		},
		{
			path: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			props: ['requests'],
			bindings: [
				{ kind: 'field' as const, component: 'packages/reports/src/built/pages/HubVaultPage.svelte', prop: 'requests', factory: 'ReadRequests' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/VaultRequestCard.svelte', prop: 'request', factory: 'ReadRequests' }
			],
			src: `<script lang="ts">let { requests = [] } = $props();</script>
<main><PageHeading title="Vault" /><ul>{#each requests as row (row.id)}<VaultRequestCard request={row} />{/each}</ul></main>`
		},
		{
			path: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
			props: ['agents'],
			bindings: [
				{ kind: 'field' as const, component: 'packages/reports/src/built/pages/HubAgentsPage.svelte', prop: 'agents', factory: 'ReadAgents' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/AgentCard.svelte', prop: 'agent', factory: 'ReadAgents' }
			],
			src: `<script lang="ts">let { agents = [] } = $props();</script>
<main><PageHeading title="Agents" /><ul>{#each agents as row (row.id)}<AgentCard agent={row} />{/each}</ul></main>`
		},
		{
			path: 'packages/reports/src/built/pages/HubPlansPage.svelte',
			props: ['plans'],
			bindings: [
				{ kind: 'field' as const, component: 'packages/reports/src/built/pages/HubPlansPage.svelte', prop: 'plans', factory: 'ReadPlans' },
				{ kind: 'field' as const, component: 'packages/reports/src/built/components/PlanCard.svelte', prop: 'plan', factory: 'ReadPlans' }
			],
			src: `<script lang="ts">let { plans = [] } = $props();</script>
<main><PageHeading title="Plans" /><ul>{#each plans as row (row.id)}<PlanCard plan={row} />{/each}</ul></main>`
		}
	];

	for (const p of goodPages) {
		const issues: string[] = [];
		checkHollowUiSource({
			path: p.path,
			fragment: parse(p.src, { modern: true }).fragment,
			declaredProps: new Set(p.props),
			bindings: p.bindings,
			issues
		});
		expect(issues, p.path).toEqual([]);
	}
});

test('bad case Agents 013210: refuses page that omits planned child action openChat or passes empty () => {}', () => {
	const bindings: HollowBinding[] = [
		{ kind: 'field', component: 'packages/reports/src/built/pages/HubAgentsPage.svelte', prop: 'agents', factory: 'ReadAgents' },
		{ kind: 'field', component: 'packages/reports/src/built/components/AgentCard.svelte', prop: 'agent', factory: 'ReadAgents' },
		{ kind: 'action', component: 'packages/reports/src/built/components/AgentCard.svelte', prop: 'openChat', factory: 'OpenAgentChat' },
		{ kind: 'field', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local' }
	];
	// Exact hollow pattern from Agents 013210 (build/0x8kn4): declares only agents, omits openChat on AgentCard
	const badOmitted = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import AgentCard from '../components/AgentCard.svelte';
let { agents = [] } = $props();
</script>
<main><PageHeading title="Agents" /><ul>{#each agents as row (row.id)}<li><AgentCard agent={row} /></li>{/each}</ul></main>`;
	const omittedIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
		fragment: parse(badOmitted, { modern: true }).fragment,
		declaredProps: new Set(['agents']),
		bindings,
		issues: omittedIssues
	});
	expect(omittedIssues.some((i) => i.includes('does not declare "openChat" in $props()'))).toBe(true);
	expect(omittedIssues.some((i) => i.includes('planned action "openChat" is omitted or empty'))).toBe(true);

	// Empty () => {} passed to child action
	const badEmptyFn = `<script lang="ts">let { agents = [], openChat = () => {} } = $props();</script>
<main><ul>{#each agents as row (row.id)}<li><AgentCard agent={row} openChat={() => {}} /></li>{/each}</ul></main>`;
	const emptyFnIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
		fragment: parse(badEmptyFn, { modern: true }).fragment,
		declaredProps: new Set(['agents', 'openChat']),
		bindings,
		issues: emptyFnIssues
	});
	expect(emptyFnIssues.some((i) => i.includes('planned action "openChat" is omitted or empty'))).toBe(true);

	// Good: declares openChat and passes it to AgentCard
	const good = `<script lang="ts">let { agents = [], openChat = () => {} } = $props();</script>
<main><ul>{#each agents as row (row.id)}<li><AgentCard agent={row} openChat={openChat} /></li>{/each}</ul></main>`;
	const goodIssues: string[] = [];
	checkHollowUiSource({
		path: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
		fragment: parse(good, { modern: true }).fragment,
		declaredProps: new Set(['agents', 'openChat']),
		bindings,
		issues: goodIssues
	});
	expect(goodIssues).toEqual([]);
});
