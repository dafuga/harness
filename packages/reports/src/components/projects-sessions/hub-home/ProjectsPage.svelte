<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { stateLabel } from '../project-overview/projectOverviewPresentation';
	import * as contracts from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import { untrack } from 'svelte';
	import * as projects from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import '$reports/lib/styles/hub-home/page-contracts.css';
	import type { ProjectsPageProps } from './hubHomeView.types';
	import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';

	import * as reviews from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type * as types from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypePage from './PrototypePage.svelte';
	import PartCard from './PartCard.svelte';
	let { view, readProject, readExplorer, overview }: ProjectsPageProps = $props();
	const proto = new PrototypesFactory();
	let imported = $state.raw<types.PrototypeImportSummary[]>([]);
	const nativeRequest = $derived(view.native?.prototypeRequest);
	const canList = $derived(view.native ? !!nativeRequest : view.owner);
	$effect(() => {
		const request = nativeRequest;
		imported = [];
		if (!canList) return;
		return reviews.observeProjectRead(
			proto.listImports(request),
			(list) => (imported = list),
			() => (imported = [])
		);
	});
	let capture = $state.raw<projects.ProjectPart>();
	let selection = $state<types.Selection>();
	const reader = $derived(view.native ? view.native.review : reviews.readPrototype);
	let chosen = $state<string>();

	let category = $state<projects.ProjectPart['category']>('Pages');
	let query = $state('');
	let explorer = $state<projects.ProjectPart[] | null>(null);
	let failed = $state(false);
	let retry = $state(0);
	const choices = $derived(projects.projectChoices(view, !!readExplorer, imported));
	const current = $derived(choices.find((row) => row.key === chosen) ?? choices[0]);
	const plan = $derived(current?.initial);
	const selected = $derived(current?.project);
	const tracker = $derived(current?.tracker);
	const snapshot = $derived(selected ? view.projectSnapshots[selected.id] : undefined);
	const parts = $derived(
		selected ? (snapshot ? projects.catalogParts(snapshot) : null) : tracker ? null : explorer
	);
	let onlyWork = $state(false);
	const work = $derived(
		current?.key === 'catalog' && view.owner && view.trackerConnected
			? projects.projectPartWork(view.projectDirectory)
			: undefined
	);
	const tagged = $derived(projects.partsWithWork(parts ?? [], work));
	const count = $derived(tagged.filter((row) => row.category === category && row.work).length);
	let filter = $state<contracts.PageFilter>();
	const scoped = $derived(
		filter && category !== 'Pages' ? tagged.filter((row) => filter?.ids.includes(row.id)) : tagged
	);
	function browse(id: string, tab: projects.ProjectPart['category'], search = '') {
		filter = contracts.pageFilter(id);
		query = search;
		category = tab;
		onlyWork = false;
	}
	const visible = $derived(projects.filterParts(scoped, category, query, onlyWork && !!work));
	$effect(() => {
		const id = selected?.id;
		const attempt = retry;

		failed = false;
		if (tracker || current?.key.startsWith('import:')) return;
		const request = untrack(() => (id ? readProject?.(id) : readExplorer?.()));
		return reviews.observeProjectRead<Awaited<typeof request>>(
			request,
			(result) => {
				if (Array.isArray(result)) explorer = result;
			},
			() => {
				if (attempt === retry) failed = true;
			}
		);
	});
	function reviewPart(part: projects.ProjectPart) {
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
	{#if plan}
		<hx-section class="oh-group" aria-label={plan.title}>
			<hx-h2>{plan.title}</hx-h2>
			<hx-button
				type="button"
				onclick={() => (selection = projects.importSelection(current.key, plan.prototype))}
				>Prototype</hx-button
			>
			<hx-p>{plan.sections.slice(1).join(' · ')}</hx-p>
		</hx-section>
	{/if}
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
	{:else if !current?.key.startsWith('import:')}
		{#if parts}<hx-p>{selected?.name ?? 'Harness'} · {projects.partCounts(parts)}</hx-p>{/if}
		<hx-input type="search" placeholder="Find a part" aria-label="Find a part" bind:value={query} />
		<hx-div class="filters"
			><hx-div class="strip tabs">
				{#each projects.categories as tab}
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
{#if plan && selection && selection.projectId === current.key && selection.commit === plan.prototype.revision}
	<PrototypePage
		{selection}
		read={() => proto.readImport(plan.prototype.project, nativeRequest)}
		close={() => (selection = undefined)}
	/>
{:else if !tracker && !selected && capture?.published && explorer?.includes(capture)}
	{@const review = capture.published}
	<PrototypePage
		selection={reviews.publishedSelection(capture.id, review)}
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
