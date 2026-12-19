<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-view overview -->
<script lang="ts">
	import NumberTile from './NumberTile.svelte';
	import TaskCard from './TaskCard.svelte';
	import ListRow from './ListRow.svelte';
	import ListGroup from './ListGroup.svelte';
	import { homePageData } from './homePageData';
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
		openReply
	}: {
		firstName?: string;
		view: HomeView;
		scope: HubScope;
		personal: PersonalWorkspaceSnapshot | null;
		navigate: (id: HubPageId) => void;
		openVault: () => void;
		vaultPending?: number;
		openReply: (id: string) => void;
	} = $props();
	const chat = homeCosChat();
	const data = $derived(homePageData(view, personal, scope));
	const tasks = () => navigate('tasks');
	const agents = () => navigate('agents');
	const reminders = () => navigate('reminders');
	function answer(event: MouseEvent, id: string) {
		if (chat) chat.openAsk(event.currentTarget as HTMLElement, id);
		else tasks();
	}
	const hour = $derived(new Date(view.now).getHours());
	const time = new Intl.DateTimeFormat(undefined, {
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
</script>

<hx-div class="oh-page" data-scope={scope}>
	<hx-div class="oh-heading">
		<hx-h2
			>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}{firstName
				? ', ' + firstName
				: ''}</hx-h2
		>
		<hx-p
			>{data.needs}
			{data.needs === 1 ? 'task needs' : 'tasks need'} you · {data.due}
			{data.due === 1 ? 'reminder' : 'reminders'} due{#if data.runningCount !== null}
				· {data.runningCount} running{/if}</hx-p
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
			status={data.runningCount === null ? 'Status unavailable' : data.runningCount + ' running'}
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
				project={ask.agentName}
				status={ask.question}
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
					project={row.project}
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
</hx-div>
