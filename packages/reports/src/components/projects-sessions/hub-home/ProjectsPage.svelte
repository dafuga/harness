<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { stateLabel } from '../project-overview/projectOverviewPresentation';
	import {
		pageFilter,
		type PageFilter
	} from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import { untrack } from 'svelte';
	import {
		catalogParts,
		partCounts,
		projectChoices,
		projectPartWork,
		partsWithWork,
		categories,
		filterParts,
		type ProjectPart
	} from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import '$reports/lib/styles/hub-home/page-contracts.css';
	import type { HomeView, ReadHomeProject } from './hubHomeView.types';
	import { readPrototype } from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type { Selection } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypePage from './PrototypePage.svelte';
	import AppPageModal from './AppPageModal.svelte';
	import type { AppViewerReader } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
	import PartCard from './PartCard.svelte';
	let {
		view,
		readProject,
		readExplorer,
		readApps,
		trustedAppHosts,
		overview
	}: {
		view: HomeView;
		readProject?: ReadHomeProject;
		readExplorer?: () => Promise<ProjectPart[]>;
		readApps?: AppViewerReader;
		trustedAppHosts?: Readonly<Record<string, readonly string[]>>;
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
	let onlyWork = $state(false);
	const work = $derived(
		current?.key === 'catalog' && view.owner && view.trackerConnected
			? projectPartWork(view.projectDirectory)
			: undefined
	);
	const tagged = $derived(partsWithWork(parts ?? [], work));
	const count = $derived(tagged.filter((row) => row.category === category && row.work).length);
	let filter = $state<PageFilter>();
	const scoped = $derived(
		filter && category !== 'Pages' ? tagged.filter((row) => filter?.ids.includes(row.id)) : tagged
	);
	function browse(id: string, tab: ProjectPart['category'], search = '') {
		filter = pageFilter(id);
		query = search;
		category = tab;
		onlyWork = false;
	}
	const visible = $derived(filterParts(scoped, category, query, onlyWork && !!work));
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
		if (!selected && part.published) {
			// Work badges decorate the card. Retain the source row for the stale-review guard.
			return () => (capture = explorer?.find((row) => row.published === part.published));
		}
		if (!selected || !snapshot || !reader || !part.version) return;
		const { branch, commit } = snapshot.revision;
		const target = { projectId: selected.id, part: part.id, version: part.version, branch, commit };
		return () => (selection = target);
	}
	function select(id: string) {
		capture = undefined;
		selection = undefined;
		chosen = id;
		filter = undefined;
		onlyWork = false;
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
		<hx-div class="filters"
			><hx-div class="strip tabs">
				{#each categories as tab}
					<hx-button type="button" aria-pressed={category === tab} onclick={() => (category = tab)}
						>{tab}</hx-button
					>
				{/each}
				<hx-button type="button" onclick={overview}>Overview</hx-button>
			</hx-div>
			{#if filter && category !== 'Pages'}
				<hx-button
					type="button"
					aria-label={'Show all, not only ' + filter.title}
					onclick={() => (filter = undefined)}>On {filter.title} ×</hx-button
				>
			{/if}
			{#if work}
				<hx-button type="button" aria-pressed={onlyWork} onclick={() => (onlyWork = !onlyWork)}
					>Has work: {count}</hx-button
				>
			{/if}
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
		{#if selected}
			{#key selected.id}
				<AppPageModal
					projectId={selected.id}
					projectName={selected.name}
					allowedHosts={trustedAppHosts?.[selected.id]}
					{readApps}
				/>
			{/key}
		{/if}
		{#if parts}
			<hx-div class="cards">
				{#each visible as part (part.id)}<PartCard
						{part}
						browse={current?.key === 'catalog' ? browse : undefined}
						review={reviewPart(part)}
					/>{:else}<hx-p
						>{query.trim() || (work && onlyWork)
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
</style>
