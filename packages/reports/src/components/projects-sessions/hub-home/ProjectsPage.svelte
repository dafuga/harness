<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { untrack } from 'svelte';
	import * as pf from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import type { ProjectsPageProps } from './hubHomeView.types';
	import { readPrototype } from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type {
		ActivePrototypeModal,
		PrototypeImportSummary
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypePage from './PrototypePage.svelte';
	import PartCard from './PartCard.svelte';
	let { view, readProject, readExplorer, overview }: ProjectsPageProps = $props();
	let modal = $state.raw<ActivePrototypeModal>();
	let imported = $state<PrototypeImportSummary[]>([]);
	const proto = new PrototypesFactory();
	const reader = $derived(view.native ? view.native.review : readPrototype);
	const nativeProto = $derived(view.native?.prototypeRequest);
	let chosen = $state<string>();
	let category = $state<pf.ProjectPart['category']>('Pages');
	let query = $state('');
	let explorer = $state<pf.ProjectPart[] | null>(null);
	let failed = $state(false);
	let retry = $state(0);
	const projects = $derived(
		pf.mergeProjects((view.native ? view.native.projects : view.projects) ?? [], imported)
	);
	const selected = $derived(
		projects.find((row) => row.id === chosen) ?? (readExplorer ? undefined : projects[0])
	);
	const snapshot = $derived(selected?.isBase ? view.projectSnapshots[selected.id] : undefined);
	const parts = $derived(selected ? (snapshot ? pf.catalogParts(snapshot) : null) : explorer);
	const visible = $derived(pf.filterParts(parts ?? [], category, query));
	$effect(() => {
		const request = nativeProto;
		if (!request && (view.native || !view.owner)) return void (imported = []);
		let active = true;
		void proto.listImports(request).then(
			(list) => active && (imported = list),
			() => active && (imported = [])
		);
		return () => void (active = false);
	});
	$effect(() => {
		const id = selected?.isBase ? selected.id : undefined;
		if (selected && !selected.isBase) return void (failed = false);
		const attempt = retry;
		let active = true;
		failed = false;
		untrack(() => (id ? readProject?.(id) : readExplorer?.()))?.then(
			(result) => active && Array.isArray(result) && (explorer = result),
			() => active && attempt === retry && (failed = true)
		);
		return () => void (active = false);
	});
	function reviewPart(part: pf.ProjectPart) {
		if (!selected && part.published) {
			const review = part.published;
			const selection = pf.publishedSelection(part, review);
			return () =>
				(modal = {
					selection,
					read: async () => review,
					ok: () => !selected && Boolean(explorer?.includes(part))
				});
		}
		if (!selected?.isBase || !snapshot || !reader || !part.version) return;
		const s = pf.partSelection(selected.id, snapshot, part);
		const ok = () =>
			selected?.id === s.projectId &&
			snapshot?.revision.commit === s.commit &&
			snapshot.revision.branch === s.branch;
		return () => (modal = { selection: s, read: reader, ok });
	}
	function openImport() {
		const t = selected?.imported;
		if (!selected || !t) return;
		modal = {
			selection: pf.importSelection(selected.id, t),
			read: () => proto.readImport(t.project, nativeProto),
			ok: () => selected?.imported?.project === t.project
		};
	}
	function select(id?: string) {
		modal = undefined;
		chosen = id;
		query = '';
		category = 'Pages';
	}
</script>

<hx-section class="oh-page" aria-label="Projects" data-harness-component="projects-page">
	{#if parts}<hx-p
			>{selected?.name ?? 'Harness'} · {pf.categories
				.map((c) => parts.filter((row) => row.category === c).length + ' ' + c.toLowerCase())
				.join(', ')}</hx-p
		>{/if}
	{#if !selected || selected.isBase}
		<hx-input type="search" placeholder="Find a part" aria-label="Find a part" bind:value={query} />
	{/if}
	<hx-div class="strip">
		{#if readExplorer}<hx-button type="button" aria-pressed={!selected} onclick={() => select()}
				>Harness catalog</hx-button
			>{/if}
		{#each projects as project (project.id)}
			<hx-button
				type="button"
				aria-pressed={selected?.id === project.id}
				onclick={() => select(project.id)}>{project.name}</hx-button
			>
		{/each}
	</hx-div>
	<hx-div class="strip tabs">
		{#if !selected || selected.isBase}
			{#each pf.categories as tab}
				<hx-button type="button" aria-pressed={category === tab} onclick={() => (category = tab)}
					>{tab}</hx-button
				>
			{/each}
		{/if}
		<hx-button type="button" onclick={overview}>Overview</hx-button>
	</hx-div>
	{#if view.projectsFailed}<hx-p>Shared projects unavailable.</hx-p>{/if}
	{#if failed}<hx-p role="status"
			>{parts ? 'Showing the last available snapshot.' : 'Parts unavailable.'}</hx-p
		><hx-button type="button" onclick={() => retry++}>Retry</hx-button>{/if}
	{#if selected?.imported}
		<hx-button type="button" onclick={openImport}>Prototype</hx-button>
	{/if}
	{#if selected?.isBase && view.native}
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
	{:else if selected?.imported && !selected.isBase}
		<hx-p>Interactive prototype · {selected.imported.revision.slice(0, 8)}</hx-p>
	{:else if !failed}
		{#if view.native && selected}<hx-p>Open the project to load its parts.</hx-p>
		{:else if !selected && !readExplorer && (view.native ? view.native.projects : view.projects) !== null}<hx-p
				>No projects available.</hx-p
			>
		{:else}<hx-p role="status">Loading parts…</hx-p>{/if}
	{/if}
</hx-section>
{#if modal?.ok()}
	<PrototypePage selection={modal.selection} read={modal.read} close={() => (modal = undefined)} />
{/if}

<style>
	.strip {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: 3px;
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
		padding: 0 8px;
		border: none;
		flex-grow: 1;
	}
	.tabs button[aria-pressed='true'] {
		color: inherit;
		background: var(--oh-line);
	}
</style>
