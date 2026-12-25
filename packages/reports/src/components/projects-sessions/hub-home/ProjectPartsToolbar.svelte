<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { PageFilter } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import {
		harnessProjectTabs,
		projectTabs
	} from '$reports/lib/projects-sessions/hub-home/projectsView';
	import type { ProjectTab } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	let {
		activeTab,
		filter,
		workCount,
		onlyWork,
		showExtendedTabs = false,
		query = $bindable(''),
		onTab,
		onClearFilter,
		onToggleWork
	}: {
		activeTab: ProjectTab;
		filter?: PageFilter;
		workCount?: number;
		onlyWork: boolean;
		showExtendedTabs?: boolean;
		query: string;
		onTab: (next: ProjectTab) => void;
		onClearFilter: () => void;
		onToggleWork: () => void;
	} = $props();

	const tabs = $derived(showExtendedTabs ? harnessProjectTabs : projectTabs);
	const isCatalogTab = $derived(
		activeTab === 'Pages' || activeTab === 'Components' || activeTab === 'Factories'
	);
	const searchLabel = $derived(
		activeTab === 'Modules' ? 'Find a module' : activeTab === 'Code' ? 'Find code' : 'Find a part'
	);
</script>

<hx-div class="filters">
	<hx-div class="strip tabs" role="group" aria-label="Project sections">
		{#each tabs as item}
			<hx-button type="button" aria-pressed={activeTab === item} onclick={() => onTab(item)}
				>{item}</hx-button
			>
		{/each}
	</hx-div>
	{#if activeTab !== 'Overview' && activeTab !== 'Platforms'}
		{#if isCatalogTab && filter && activeTab !== 'Pages'}
			<hx-button
				type="button"
				aria-label={'Show all, not only ' + filter.title}
				onclick={onClearFilter}>On {filter.title} ×</hx-button
			>
		{/if}
		{#if isCatalogTab && workCount !== undefined}
			<hx-button type="button" aria-pressed={onlyWork} onclick={onToggleWork}
				>Has work: {workCount}</hx-button
			>
		{/if}
		<hx-span class="proj-find-wrap">
			<hx-svg
				class="proj-find-icon"
				viewBox="0 0 24 24"
				width="15"
				height="15"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				aria-hidden="true"
			>
				<hx-svg-circle cx="11" cy="11" r="7" />
				<hx-svg-path d="m20 20-3.5-3.5" />
			</hx-svg>
			<hx-input
				type="search"
				class="proj-find"
				placeholder={searchLabel}
				aria-label={searchLabel}
				bind:value={query}
			/>
		</hx-span>
	{/if}
</hx-div>
