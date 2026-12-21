<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import NumberTile from './NumberTile.svelte';
	import type { ProjectOverviewData } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	let {
		projectName,
		overview,
		initial,
		onPrototype,
		onOpenBoard
	}: {
		projectName: string;
		overview: ProjectOverviewData;
		initial?: { title: string; sections: readonly string[] };
		onPrototype?: () => void;
		onOpenBoard?: () => void;
	} = $props();
	const todoStatus = $derived(
		overview.counts.blocked && overview.counts.blocked > 0
			? `${overview.counts.blocked} blocked`
			: ''
	);
	const noop = () => {};
</script>

{#if initial}
	<ListGroup title={initial.title} label="Prototype" open={onPrototype}>
		{#each initial.sections.slice(1) as section}
			<ListRow title={section} />
		{/each}
	</ListGroup>
{:else}
	<hx-div class="proj-overview" aria-live="polite" data-harness-component="project-overview-tab">
		<hx-div class="oh-tiles proj-tiles">
			<NumberTile
				id="proj-needs"
				label="Needs you"
				number={overview.counts.needsYou}
				status=""
				open={onOpenBoard ?? noop}
			/>
			<NumberTile
				id="proj-doing"
				label="In progress"
				number={overview.counts.inProgress}
				status=""
				open={onOpenBoard ?? noop}
			/>
			<NumberTile
				id="proj-todo"
				label="To do"
				number={overview.counts.todo}
				status={todoStatus}
				open={onOpenBoard ?? noop}
			/>
			<NumberTile
				id="proj-done"
				label="Done"
				number={overview.counts.done}
				status=""
				open={onOpenBoard ?? noop}
			/>
		</hx-div>
		<hx-div class="oh-two proj-ov-grid">
			<ListGroup
				title="Open tasks"
				label={onOpenBoard ? 'Open the board' : undefined}
				open={onOpenBoard}
			>
				{#each overview.tasks as row (row.id)}
					<ListRow title={row.title} quietLine={row.quietLine} dotColor={row.dotColor} />
				{:else}
					<EmptyMessage text="No open tasks." />
				{/each}
			</ListGroup>
			<hx-div class="proj-ov-side">
				<ListGroup title="Plans and repeating jobs">
					{#each overview.plansAndJobs as row (row.id)}
						<ListRow title={row.title} quietLine={row.quietLine} dotColor={row.dotColor} />
					{:else}
						<EmptyMessage text="No plan yet." />
					{/each}
				</ListGroup>
				<ListGroup title="Agents">
					{#each overview.agents as row (row.id)}
						<ListRow title={row.title} quietLine={row.quietLine} dotColor={row.dotColor} />
					{:else}
						<EmptyMessage text={`No agents on ${projectName}.`} />
					{/each}
				</ListGroup>
			</hx-div>
		</hx-div>
	</hx-div>
{/if}

<style>
	.proj-overview {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-14);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.proj-ov-side {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-14);
		min-width: 0;
	}
	.proj-tiles {
		align-items: stretch;
	}
	.proj-overview :global(.dot.info) {
		background: var(--oh-info);
	}
	.proj-tiles :global(.oh-tile[data-home-tile='proj-needs'] strong) {
		color: var(--oh-warn);
	}
	.proj-tiles :global(.oh-tile[data-home-tile='proj-doing'] strong) {
		color: var(--oh-info);
	}
	.proj-tiles :global(.oh-tile[data-home-tile='proj-done'] strong) {
		color: var(--oh-ok);
	}
	.proj-tiles :global(.oh-tile[data-home-tile='proj-todo'] .oh-status) {
		color: var(--oh-warn);
	}
</style>
