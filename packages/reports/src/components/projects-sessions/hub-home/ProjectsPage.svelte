<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { stateLabel } from '../project-overview/projectOverviewPresentation';
	import { untrack } from 'svelte';
	import {
		catalogParts,
		partCounts,
		projectChoices,
		categories,
		filterParts,
		type ProjectPart
	} from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import type { HomeView, ReadHomeProject } from './hubHomeView.types';
	import { readPrototype } from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type { Selection } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypePage from './PrototypePage.svelte';
	import PartCard from './PartCard.svelte';
	let {
		view,
		readProject,
		readExplorer,
		overview
	}: {
		view: HomeView;
		readProject?: ReadHomeProject;
		readExplorer?: () => Promise<ProjectPart[]>;
		overview: () => void;
	} = $props();
	let capture = $state.raw<ProjectPart>();
	let selection = $state<Selection>();
	const reader = $derived(view.native ? view.native.review : readPrototype);
	let chosen = $state<string>();

	let category = $state<ProjectPart['category']>('Pages');
	let query = $state('');
	let explorer = $state<ProjectPart[] | null>(null);
	let failed = $state(false);
	let retry = $state(0);
	const choices = $derived(projectChoices(view, !!readExplorer));
	const current = $derived(choices.find((row) => row.key === chosen) ?? choices[0]);
	const selected = $derived(current?.project);
	const tracker = $derived(current?.tracker);
	const snapshot = $derived(selected ? view.projectSnapshots[selected.id] : undefined);
	const parts = $derived(
		selected ? (snapshot ? catalogParts(snapshot) : null) : tracker ? null : explorer
	);
	const visible = $derived(filterParts(parts ?? [], category, query));
	$effect(() => {
		const id = selected?.id;
		const attempt = retry;
		let active = true;
		failed = false;
		if (tracker) return;
		const request = untrack(() => (id ? readProject?.(id) : readExplorer?.()));
		request?.then(
			(result) => {
				if (active && Array.isArray(result)) explorer = result;
			},
			() => {
				if (active && attempt === retry) failed = true;
			}
		);
		return () => {
			active = false;
		};
	});
	function reviewPart(part: ProjectPart) {
		if (!selected && part.published) return () => (capture = part);
		if (!selected || !snapshot || !reader || !part.version) return;
		const { branch, commit } = snapshot.revision;
		const target = { projectId: selected.id, part: part.id, version: part.version, branch, commit };
		return () => (selection = target);
	}
	function select(id: string) {
		capture = undefined;
		selection = undefined;
		chosen = id;
		query = '';
		category = 'Pages';
	}
</script>

<hx-section class="oh-page" aria-label="Projects" data-harness-component="projects-page">
	<hx-div class="strip" role="group" aria-label="Choose a project">
		{#each choices as row (row.key)}
			<hx-button type="button" aria-pressed={current === row} onclick={() => select(row.key)}
				>{row.label}</hx-button
			>
		{/each}
	</hx-div>
	{#if tracker}
		<hx-div class="oh-group project-overview" aria-live="polite">
			<hx-h2>{tracker.name} · Overview</hx-h2>
			<hx-p
				>{stateLabel(tracker.state)}{#if tracker.needsYou !== undefined}
					{' · '}{tracker.needsYou} {tracker.needsYou === 1 ? 'needs' : 'need'} you{/if}</hx-p
			>
			{#if tracker.counts}
				{@const work = tracker.counts}
				<hx-p
					>{work.open} open · {work.in_progress} in progress · {work.blocked} blocked · {work.done} done</hx-p
				>
			{/if}
		</hx-div>
	{:else}
		{#if parts}<hx-p>{selected?.name ?? 'Harness'} · {partCounts(parts)}</hx-p>{/if}
		<hx-input type="search" placeholder="Find a part" aria-label="Find a part" bind:value={query} />
		<hx-div class="strip tabs">
			{#each categories as tab}
				<hx-button type="button" aria-pressed={category === tab} onclick={() => (category = tab)}
					>{tab}</hx-button
				>
			{/each}
			<hx-button type="button" onclick={overview}>Overview</hx-button>
		</hx-div>
		{#if view.projectsFailed}<hx-p>Shared projects unavailable.</hx-p>{/if}
		{#if failed}<hx-p role="status"
				>{parts ? 'Showing the last available snapshot.' : 'Parts unavailable.'}</hx-p
			><hx-button type="button" onclick={() => retry++}>Retry</hx-button>{/if}
		{#if selected && view.native}
			<hx-button
				type="button"
				disabled={view.native.projectBusy}
				onclick={() => selected && view.native?.openProject(selected.id)}
				>Open {selected.name}</hx-button
			>
		{/if}
		{#if parts}
			<hx-div class="cards">
				{#each visible as part (part.id)}<PartCard {part} review={reviewPart(part)} />{:else}<hx-p
						>{query.trim()
							? 'No matching parts.'
							: 'No ' + category.toLowerCase() + ' published.'}</hx-p
					>{/each}
			</hx-div>
		{:else if !failed}
			{#if view.native && selected}<hx-p>Open the project to load its parts.</hx-p>
			{:else if !selected && !readExplorer && (view.native ? view.native.projects : view.projects) !== null}<hx-p
					>No projects available.</hx-p
				>
			{:else}<hx-p role="status">Loading parts…</hx-p>{/if}
		{/if}
	{/if}
</hx-section>
{#if !tracker && !selected && capture?.published && explorer?.includes(capture)}
	{@const review = capture.published}
	<PrototypePage
		selection={{
			projectId: 'Harness',
			branch: '',
			commit: '',
			version: review.images[0].state,
			part: capture.id
		}}
		read={async () => review}
		close={() => (capture = undefined)}
	/>
{:else if selection && reader && selected?.id === selection.projectId && snapshot?.revision.commit === selection.commit && snapshot.revision.branch === selection.branch}
	<PrototypePage {selection} read={reader} close={() => (selection = undefined)} />
{/if}

<style>
	.project-overview {
		overflow-wrap: anywhere;
	}
	.strip {
		min-width: 0;
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: 4px;
	}
	input,
	button {
		color: inherit;
		font: inherit;
		font-size: 14px;
		background: var(--oh-card);
		border: 1px solid var(--oh-line);
		border-radius: 24px;
		padding: 0 14px;
		min-height: 44px;
		min-width: 0;
	}
	button {
		cursor: pointer;
		flex-shrink: 0;
		font-weight: 600;
		min-width: max-content;
	}
	button[aria-pressed='true'] {
		color: var(--oh-warn);
		border-color: currentColor;
		background: color-mix(in srgb, var(--oh-warn) 12%, transparent);
	}
	.cards {
		display: grid;
		gap: 14px;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		align-items: start;
	}
	.tabs {
		gap: 2px;
		border-radius: 25px;
		background: var(--oh-card);
	}
	.tabs button {
		font-size: 12.5px;
		padding: 0 6px;
		border: none;
		flex-grow: 1;
	}
	.tabs button[aria-pressed='true'] {
		color: inherit;
		background: var(--oh-line);
	}
</style>
