<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-view overview -->
<script lang="ts">
	import NumberTile from './NumberTile.svelte';
	import TaskCard from './TaskCard.svelte';
	import ListRow from './ListRow.svelte';
	import ListGroup from './ListGroup.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import { getContext } from 'svelte';
	import { homePageData, homeTaskCounter, type HomeTaskCounter } from './homePageData';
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
		/** Reads again after the computer did not answer. */
		retry?: () => void;
	} = $props();
	const chat = homeCosChat();
	const countTasks = getContext<HomeTaskCounter | undefined>(homeTaskCounter);
	const data = $derived(
		homePageData(view, personal, scope, countTasks, vaultPending ?? null)
	);
	// No answer yet, no answer at all, or an answer with nothing in it.
	const state = $derived.by(() => {
		if (!view.overview) return 'loading';
		if (view.overview.status === 'unavailable' && view.owner && !view.needsMac && !data.needs)
			return 'unavailable';
		const listed = data.needs + data.running.length + data.entries.length;
		if (view.overview.status === 'ready' && data.taskCount === 0 && !listed && !vaultPending)
			return 'empty';
		return 'ready';
	});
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
	const tasks = () => navigate('tasks');
	const agents = () => navigate('agents');
	const reminders = () => navigate('reminders');
	function answer(event: MouseEvent, id: string) {
		if (chat) chat.openAsk(event.currentTarget as HTMLElement, id);
		else tasks();
	}
	const openTile = { tasks, reminders, agents, vault: () => openVault() };
	const hour = $derived(new Date(view.now).getHours());
	const time = new Intl.DateTimeFormat(undefined, {
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
</script>

<hx-div data-part="HomePage" class="oh-page" data-scope={scope}>
	{#if state !== 'ready'}
		<hx-div class="oh-heading">
			<hx-h2>Home</hx-h2>
			{#if state === 'loading'}<hx-p>Loading…</hx-p>{/if}
		</hx-div>
	{/if}
	{#if state === 'loading'}
		<hx-div class="oh-loading" aria-busy="true"
			>{#each Array(6) as _, i (i)}<hx-div class="oh-skeleton" aria-hidden="true"
				></hx-div>{/each}</hx-div
		>
	{:else if state === 'unavailable'}
		<ListGroup title="This page could not load">
			<hx-p>The main Mac is not answering. Your tasks are safe.</hx-p>
			{#if retry}<hx-button type="button" class="btn pri oh-retry" onclick={retry}
					>Try again</hx-button
				>{/if}
		</ListGroup>
	{:else if state === 'empty'}
		<EmptyMessage title="Nothing to do" text="New tasks and reminders will show here." />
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
			{#each data.tiles as tile (tile.id)}
				<NumberTile
					id={tile.id}
					label={tile.label}
					number={tile.number}
					status={tile.status}
					open={openTile[tile.id]}
				/>
			{/each}
		</hx-div>
		<ListGroup title="Needs you" label="Open the board" open={tasks}>
			{#each data.asks as ask (ask.itemId)}
				<TaskCard
					layout="home"
					id={ask.itemId}
					title={ask.title}
					project={formatProjectName(ask.agentName)}
					status={formatModelName(models.get(ask.itemId)) ?? ''}
					open={(event) => answer(event, ask.itemId)}
					action={{
						label: chat ? (ask.options.length ? 'Choose' : 'Answer') : 'Open board',
						run: (event) => answer(event, ask.itemId)
					}}
				/>
			{/each}
			{#each data.replies as reply (reply.id)}
				<TaskCard
					layout="home"
					id={reply.id}
					title={reply.title}
					status={reply.agentLabel}
					open={() => openReply(reply.id)}
					action={{ label: 'Review reply', run: () => openReply(reply.id) }}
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
	.oh-page :global(.oh-group .li:has(.actions)) {
		flex-wrap: nowrap;
	}
	.oh-page :global(.oh-group .actions) {
		flex: none;
		width: auto;
		padding-left: 0;
	}
	.oh-page :global(.oh-group .li:has(.actions) strong) {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.oh-page :global(.oh-group .li:has(.actions) .sub) {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
