<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-view overview -->
<script lang="ts">
	import NumberTile from './NumberTile.svelte';
	import TaskCard from './TaskCard.svelte';
	import ListRow from './ListRow.svelte';
	import HubPageState from './HubPageState.svelte';
	import ListGroup from './ListGroup.svelte';
	import { getContext } from 'svelte';
	import { homePageData, homeRowContext, homeRowMaps, homeTaskCounter, type HomeTaskCounter } from './homePageData';
	import { summarizeAgentCards } from '$reports/lib/projects-sessions/hub-home/AgentsFactory';
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import { homeCosChat } from './hubHomeChatContext.svelte';
	import type { HomeView } from './hubHomeView.types';
	import type { PersonalWorkspaceSnapshot } from './hubPersonalWorkspace.types';
	import type { HubPageId } from './hubPagesShell.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		firstName,
		view,
		scope,
		personal,
		navigate,
		openVault,
		vaultPending,
		openReply,
		loading = false,
		retry
	}: {
		firstName?: string;
		view: HomeView;
		scope: HubScope;
		personal: PersonalWorkspaceSnapshot | null;
		navigate: (id: HubPageId) => void;
		openVault: () => void;
		vaultPending?: number;
		openReply: (id: string) => void;
		loading?: boolean;
		retry?: () => void;
	} = $props();
	const chat = homeCosChat();
	const countTasks = getContext<HomeTaskCounter | undefined>(homeTaskCounter);
	const data = $derived(homePageData(view, personal, scope, countTasks));
	// Same running rule as the Agents page: offline sessions never count as running.
	const runningAgentCount = $derived(
		data.agentCount === null ? null : summarizeAgentCards(data.agentCards, view.agents).running
	);
	const models = $derived.by(() => {
		const byItem = new Map<string, string>();
		if (scope === 'personal') return byItem;
		const live = view.trackerConnected && view.computers?.snapshot?.liveOverview;
		if (live) {
			for (const project of live.projects)
				for (const row of project.rows) if (row.model) byItem.set(row.itemId, row.model);
		}
		for (const agent of view.agents ?? [])
			if (agent.itemId && agent.model) byItem.set(agent.itemId, agent.model);
		return byItem;
	});
	const maps = $derived(homeRowMaps(view));
	const contexts = $derived(homeRowContext(view));
	const tasks = () => navigate('tasks');
	const agents = () => navigate('agents');
	const reminders = () => navigate('reminders');
	function answer(event: MouseEvent, id: string) {
		if (chat) chat.openAsk(event.currentTarget as HTMLElement, id);
		else tasks();
	}
	// Work lists Tracker tasks. A single agent may have multiple runs or be waiting on a decision.
	const agentActivity = $derived.by(() => {
		if (scope === 'personal') {
			return runningAgentCount === null ? 'Status unavailable' : runningAgentCount + ' running';
		}
		if (data.runningCount === null) return 'Runs unavailable';
		return data.runningCount === 1 ? '1 running task' : data.runningCount + ' running tasks';
	});
	const isUnavailable = $derived(!loading && !view.trackerConnected && view.overview?.status === 'unavailable' && !data.needs && data.reminderCount === null);
	const isEmpty = $derived(!loading && view.trackerConnected && data.taskCount === 0 && data.reminderCount === 0 && !data.needs && !data.running.length);
	const hour = $derived(new Date(view.now).getHours());
	const time = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
</script>

<hx-div data-part="HomePage" class="oh-page" data-scope={scope}>
	{#if loading || isUnavailable || isEmpty}
		<hx-div class="oh-heading"><hx-h2>Home</hx-h2></hx-div>
		{#if loading}<HubPageState kind="loading" />
		{:else if isUnavailable}<HubPageState kind="unavailable" {retry} />
		{:else}<HubPageState kind="empty" title="Nothing to do" text="New tasks and reminders will show here." />{/if}
	{:else}
	<hx-div class="oh-heading">
		<hx-h2
			>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}{firstName
				? ', ' + firstName
				: ''}</hx-h2
		>
		<hx-p
			>{`${data.needs} ${data.needs === 1 ? 'task needs' : 'tasks need'} you · ${data.due} ${data.due === 1 ? 'reminder' : 'reminders'} due${data.runningCount !== null ? ` · ${data.runningCount} running` : ''}`}</hx-p
		>
	</hx-div>
	<hx-div class="oh-tiles">
		<NumberTile
			id="tasks"
			label="Tasks"
			number={data.taskCount}
			status={data.needs + ' need you'}
			open={tasks}
		/>
		<NumberTile
			id="reminders"
			label="Reminders"
			number={data.reminderCount}
			status={data.due + ' due now'}
			open={reminders}
		/>
		<NumberTile
			id="agents"
			label="Agents"
			number={data.agentCount}
			status={agentActivity}
			open={agents}
		/>
		<NumberTile
			id="vault"
			label="Vault"
			number={vaultPending ?? null}
			status="waiting for approval"
			open={openVault}
		/>
	</hx-div>
	<ListGroup title="Needs you" label="Open the board" open={tasks}>
		{#each data.asks as ask (ask.itemId)}
			<TaskCard
				layout="home"
				id={ask.itemId}
				title={ask.title}
				project={formatProjectName(ask.agentName)}
				status={[formatModelName(models.get(ask.itemId)), 'needs you'].filter(Boolean).join(' · ')}
				context={contexts.get(ask.itemId)}
				map={maps.get(ask.itemId)}
				open={(event) => answer(event, ask.itemId)}
				action={{
					label: chat ? (ask.options.length ? 'Choose' : 'Answer') : 'Open board',
					run: (event) => answer(event, ask.itemId)
				}}
			/>
		{/each}
		{#each data.replies as pair (pair.task.id)}
			<TaskCard
				layout="home"
				id={pair.task.id}
				title={pair.task.title}
				status={pair.task.agent.label}
				open={() => openReply(pair.task.id)}
				action={{ label: 'Review reply', run: () => openReply(pair.task.id) }}
			/>
		{/each}
		{#if !data.needs}<hx-p
				>{data.taskCount === null ? 'Tasks unavailable.' : 'Nothing needs you right now.'}</hx-p
			>{/if}
	</ListGroup>
	<hx-div class="oh-two">
		<ListGroup title="Running now" label="All agents" open={agents}>
			{#each data.running as row ([row.project, row.key].join(':'))}
				<TaskCard
					layout="home"
					id={row.key}
					title={row.title}
					project={formatProjectName(row.project)}
					status={row.computer || 'Running'}
					tone="ok"
					open={agents}
				/>
			{:else}<hx-p
					>{data.runningCount === null
						? 'Runs unavailable.'
						: data.runningCount
							? data.runningCount + ' running.'
							: 'Nothing is running.'}</hx-p
				>{/each}
		</ListGroup>
		<ListGroup title="Next reminders" label="All reminders" open={reminders}>
			{#each data.entries.slice(0, 4) as entry (entry.id)}
				<ListRow
					title={entry.title}
					quietLine={[
						Date.parse(entry.at) <= view.now ? 'Due now' : time.format(new Date(entry.at)),
						entry.context
					]
						.filter(Boolean)
						.join(' · ')}
					dotColor={Date.parse(entry.at) <= view.now ? 'warn' : undefined}
					open={reminders}
				/>
			{:else}<hx-p>{data.reminderCount === null ? 'Reminders unavailable.' : 'No reminders.'}</hx-p
				>{/each}
		</ListGroup>
	</hx-div>
	{/if}
</hx-div>

<style>
	.oh-page { --oh-card: var(--hx-color-surface-raised); }
	.oh-page :global(.oh-group .actions button) { min-height: 34px; background: var(--hx-color-bubble, #2a2a28); border-color: var(--oh-line); }
	.oh-page :global(.oh-tile) { min-height: 115px; display: flex; flex-direction: column; justify-content: space-between; }
	@media (max-width: 719px) {
		.oh-page :global(.oh-group [data-task-id] .li) { flex-wrap: wrap; }
		.oh-page :global(.oh-group [data-task-id] .actions) { width: 100%; max-width: none; padding-left: var(--hx-space-20); }
	}
	@media (min-width: 720px) {
		.oh-page :global(.hps-error) { margin-top: var(--hx-space-6); }
		.oh-page :global(.oh-group .li:has(.actions)) { flex-wrap: nowrap; }
		.oh-page :global(.oh-group .actions) { flex: none; width: auto; padding-left: 0; }
	}
	.oh-page :global(.oh-group .li:has(.actions) strong) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
	.oh-page :global(.oh-group .li:has(.actions) .sub) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
