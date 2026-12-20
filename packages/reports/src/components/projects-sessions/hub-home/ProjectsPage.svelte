<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { untrack } from 'svelte';
	import {
		pageFilter,
		type PageFilter
	} from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import * as PF from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import type {
		ProjectPart,
		ProjectTab
	} from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import * as PO from '$reports/lib/projects-sessions/hub-home/projectOverviewData';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import '$reports/lib/styles/hub-home/page-contracts.css';
	import type { HomeView, ReadHomeProject } from './hubHomeView.types';
	import { readPrototype } from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type { Selection } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import EmptyMessage from './EmptyMessage.svelte';
	import PartCard from './PartCard.svelte';
	import PartDetailSheet from './PartDetailSheet.svelte';
	import ProjectOverviewTab from './ProjectOverviewTab.svelte';
	import ProjectPartsToolbar from './ProjectPartsToolbar.svelte';
	import PrototypePage from './PrototypePage.svelte';
	let {
		view,
		readProject,
		readExplorer
	}: {
		view: HomeView;
		readProject?: ReadHomeProject;
		readExplorer?: () => Promise<ProjectPart[]>;
	} = $props();
	let capture = $state.raw<ProjectPart>();
	let selection = $state<Selection>();
	let detailPart = $state.raw<ProjectPart>();
	let detailOrigin = $state<HTMLElement>();
	let chosen = $state<string>();
	let tab = $state<ProjectTab>('Pages');
	let query = $state('');
	let explorer = $state<ProjectPart[] | null>(null);
	let failed = $state(false);
	let retry = $state(0);
	let onlyWork = $state(false);
	let filter = $state<PageFilter>();
	const reader = $derived(view.native ? view.native.review : readPrototype);
	const choices = $derived(PF.projectChoices(view, !!readExplorer));
	const current = $derived(choices.find((row) => row.key === chosen) ?? choices[0]);
	const selected = $derived(current?.project);
	const tracker = $derived(current?.tracker);
	const snapshot = $derived(selected ? view.projectSnapshots[selected.id] : undefined);
	const parts = $derived.by(() => {
		if (selected) return snapshot ? PF.catalogParts(snapshot) : null;
		return tracker ? null : explorer;
	});
	const activeTab = $derived<ProjectTab>(!parts?.length && tracker ? 'Overview' : tab);
	const category = $derived<ProjectPart['category']>(
		activeTab === 'Overview' ? 'Pages' : activeTab
	);
	const isCatalog = $derived(current?.key === 'catalog');
	const work = $derived(
		isCatalog && view.owner && view.trackerConnected
			? PF.projectPartWork(view.projectDirectory)
			: undefined
	);
	const tagged = $derived(PF.partsWithWork(parts ?? [], work));
	const count = $derived(tagged.filter((row) => row.category === category && row.work).length);
	const scoped = $derived(
		filter && category !== 'Pages' ? tagged.filter((row) => filter?.ids.includes(row.id)) : tagged
	);
	const visible = $derived(PF.filterParts(scoped, category, query, onlyWork && !!work));
	const projectName = $derived(tracker?.name ?? selected?.name ?? 'Harness');
	const projectOverview = $derived(PO.buildProjectOverview(view, projectName, tracker?.needsYou));
	const summary = $derived(PO.projectSummaryText({ projectName, tab: activeTab, parts, tracker }));
	const emptyText = $derived(PO.partsEmptyMessage(category, query, onlyWork && !!work));
	const placeholder = $derived(
		PO.partsPlaceholder({ view, selected, readExplorer: !!readExplorer })
	);
	function browse(id: string, nextTab: ProjectPart['category'], search = '') {
		filter = pageFilter(id);
		query = search;
		tab = nextTab;
		onlyWork = false;
	}
	function openPartById(id: string) {
		const match = tagged.find((row) => row.id === id);
		detailPart = match;
		if (!match) query = id;
	}
	$effect(() => {
		const id = selected?.id;
		const attempt = retry;
		let active = true;
		failed = false;
		if (tracker) return;
		untrack(() => (id ? readProject?.(id) : readExplorer?.()))?.then(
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
		if (!selected && part.published)
			return () => (capture = explorer?.find((r) => r.published === part.published));
		if (!selected || !snapshot || !reader || !part.version) return;
		const { branch, commit } = snapshot.revision;
		const target = { projectId: selected.id, part: part.id, version: part.version, branch, commit };
		return () => (selection = target);
	}
	function select(id: string) {
		capture = undefined;
		selection = undefined;
		detailPart = undefined;
		chosen = id;
		filter = undefined;
		onlyWork = false;
		query = '';
		tab = 'Pages';
	}
</script>

<hx-section class="oh-page" aria-label="Projects" data-harness-component="projects-page">
	<hx-div class="proj-head">
		<hx-p class="proj-summary">{summary}</hx-p>
		{#if selected && view.native}
			<hx-button
				type="button"
				class="proj-open-btn"
				disabled={view.native.projectBusy}
				onclick={() => selected && view.native?.openProject(selected.id)}
				>Open {selected.name}</hx-button
			>
		{/if}
	</hx-div>
	<hx-div class="strip" role="group" aria-label="Choose a project">
		{#each choices as row (row.key)}
			<hx-button type="button" aria-pressed={current === row} onclick={() => select(row.key)}
				>{row.label}</hx-button
			>
		{/each}
	</hx-div>
	{#if parts?.length}
		<ProjectPartsToolbar
			{activeTab}
			{filter}
			workCount={work ? count : undefined}
			{onlyWork}
			bind:query
			onTab={(next) => (tab = next)}
			onClearFilter={() => (filter = undefined)}
			onToggleWork={() => (onlyWork = !onlyWork)}
		/>
	{/if}
	{#if activeTab === 'Overview'}
		<ProjectOverviewTab {projectName} overview={projectOverview} />
	{:else}
		{#if view.projectsFailed}<hx-p>Shared projects unavailable.</hx-p>{/if}
		{#if failed}<EmptyMessage
				kind="error"
				text={parts ? 'Showing the last available snapshot.' : 'Parts unavailable.'}
				retry={() => retry++}
			/>{/if}
		{#if parts}
			{#if visible.length}
				<hx-div class="cards">
					{#each visible as part (part.id)}
						<PartCard
							{part}
							selected={detailPart?.id === part.id}
							onOpen={(trigger) => {
								detailOrigin = trigger;
								detailPart = part;
							}}
						/>
					{/each}
				</hx-div>
			{:else}<EmptyMessage text={emptyText} />{/if}
		{:else if !failed}
			<EmptyMessage kind={placeholder.kind} text={placeholder.text} />
		{/if}
	{/if}
</hx-section>
{#if detailPart}
	<PartDetailSheet
		part={detailPart}
		showGroups={isCatalog}
		returnFocusTo={detailOrigin}
		onClose={() => (detailPart = undefined)}
		onBrowse={isCatalog ? browse : undefined}
		onOpenPart={openPartById}
		onReview={reviewPart(detailPart)}
	/>
{/if}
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
