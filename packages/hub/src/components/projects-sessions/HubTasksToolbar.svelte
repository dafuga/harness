<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ejq4zmqiil -->
<script lang="ts">
	import type { BoardToolbar } from '$reports/components/projects-sessions/hub-home/hubHomeBoardView.types';
	import AddButton from '../shared-primitives/AddButton.svelte';
	import FilterPill from '../shared-primitives/FilterPill.svelte';
	import SearchInput from '../shared-primitives/SearchInput.svelte';

	let { board, project, search, selectProject, searchTasks, newTask }: BoardToolbar = $props();
</script>

<hx-div class="hb-toolbar" data-harness-component="hub-tasks-toolbar">
	<hx-div class="hb-chips" role="group" aria-label="Filter by project">
		<FilterPill
			label="All projects"
			count={board.open}
			selected={!project}
			onclick={() => selectProject('')}
		/>
		{#each board.projects as entry (entry.name)}
			<FilterPill
				label={entry.name}
				count={entry.total}
				selected={project === entry.name}
				onclick={() => selectProject(entry.name)}
			/>
		{/each}
	</hx-div>
	<hx-div class="hb-tools">
		<SearchInput label="Search tasks" bind:value={() => search, searchTasks} />
		<AddButton
			label="New task"
			opensDialog
			showOnPhone
			onclick={(event) => newTask(event.currentTarget)}
		/>
	</hx-div>
</hx-div>
