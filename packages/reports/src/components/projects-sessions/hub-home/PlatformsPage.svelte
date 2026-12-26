<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import * as PF from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import PlatformCard from './PlatformCard.svelte';
	import PlatformMatrix from './PlatformMatrix.svelte';
	import PartCard from './PartCard.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import CommentBadge from './CommentBadge.svelte';
	import {
		readProjectApps,
		readProjectAppComments
	} from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
	import {
		usePreview, pageFetch,
		previewFetcher
	} from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import type { ProjectCommitBuildContext } from './partCommitBuild.types';
	let {
		projectId,
		allowedHosts,
		counts,
		platforms,
		rows,
		commitBuild,
		loading = false,
		error = null,
		onRetry,
		selected = $bindable(),
		onOpen
	}: {
		projectId?: string;
		allowedHosts?: readonly string[];
		counts?: ReadonlyMap<string, number>;
		platforms: PF.Platform[];
		rows: PF.Placement[];
		commitBuild?: ProjectCommitBuildContext;
		loading?: boolean;
		error?: string | null;
		onRetry?: () => void;
		selected?: string;
		onOpen: (part: ProjectPart, origin: HTMLElement, comment?: boolean) => void;
	} = $props();
	const native = usePreview();
 const browserRead=pageFetch('platforms');
	let restoredProject = $state<string>();
	$effect.pre(() => {
		if (!projectId || loading || error || !platforms.length || projectId === restoredProject) return;
		restoredProject = projectId;
		if (selected) return;
		const saved = PF.readLastPlatform(projectId);
		if (saved && platforms.some((item) => item.id === saved)) selected = saved;
	});
	let loaded = $state.raw<ReadonlyMap<string, number>>();
	$effect(() => {
		loaded = undefined;
		if (!projectId || selected || counts) return;
		const req = { projectId, allowedHosts, fetcher: previewFetcher(native(), projectId) ?? browserRead };
		let active = true;
		readProjectApps(req)
			.then(async (apps) => {
				if (!active || !apps.ok) return;
				const environment = apps.environments.find((e) => e.id === apps.selectedEnvironmentId);
				if (!environment) return;
				const result = await readProjectAppComments({
					...req,
					environment,
					revision: apps.revision,
					pageId: 'ProjectsPage'
				});
				if (active && result.ok) loaded = result.comments.openByPart;
			})
			.catch(() => {
				if (active) loaded = undefined;
			});
		return () => {
			active = false;
		};
	});
	let kind = $state<PF.Kind>();
	let scope = $state<PF.Scope>('all');
	let work = $state(false);
	let query = $state('');
	const p = $derived(platforms.find((item) => item.id === selected));
	const groups = $derived(p ? PF.counts(rows, p.id) : []);
	const current = $derived(groups.find((g) => g.kind === kind) ?? groups[0]);
	const list = $derived(
		p && current ? PF.partsFor(rows, p.id, current.kind, { scope, query, work }) : []
	);
	const filters = ['all', 'shared', 'only'] as const;
	function choose(id?: string, k?: PF.Kind) {
		selected = id;
		if (projectId) PF.saveLastPlatform(projectId, id);
		kind = k;
		scope = 'all';
		work = false;
		query = '';
	}
	function details(item: PF.Platform, origin: HTMLElement, comment = false) {
		onOpen(
			{
				id: item.id,
				title: item.name,
				summary: item.description,
				category: 'Components',
				status: item.status,
				version: item.version ?? undefined
			},
			origin,
			comment
		);
	}
</script>

<hx-section data-part="PlatformsPage" aria-label="Platforms">
	{#if loading}
		<hx-div class="pf-grid" data-state="loading" aria-busy="true" aria-label="Loading platforms">
			{#each [1, 2, 3, 4, 5, 6] as n (n)}
				<hx-div class="pf-box pf-skeleton" aria-hidden="true">
					<hx-div class="pf-skeleton-bar"></hx-div>
					<hx-div class="pf-skeleton-bar pf-short"></hx-div>
					<hx-div class="pf-skeleton-bar"></hx-div>
				</hx-div>
			{/each}
		</hx-div>
	{:else if error}<EmptyMessage kind="error" text={error} retry={onRetry} />
	{:else if !platforms.length}<EmptyMessage kind="empty" text="No platforms yet." />
	{:else if !p}
		<hx-div class="pf-grid">
			{#each platforms as platform (platform.id)}
				{@const meta = commitBuild?.platforms?.[platform.id]}
				<PlatformCard
					p={platform}
					{rows}
					commit={meta?.commit}
					build={meta?.build}
					choose={() => choose(platform.id)}
				>
					<CommentBadge
						count={(counts ?? loaded)?.get(platform.id) ?? 0}
						open={(e) => details(platform, e.currentTarget)}
					/>
				</PlatformCard>
			{/each}
		</hx-div>
		<PlatformMatrix {platforms} {rows} platformStatus={commitBuild?.platforms} {choose} />
	{:else}
		{@const item = p}
		{@const meta = commitBuild?.platforms?.[item.id]}
		<hx-div class="pf-row"
			><hx-button type="button" onclick={() => choose()}>← All platforms</hx-button></hx-div
		>
		<PlatformCard {p} {rows} commit={meta?.commit} build={meta?.build}>
			<hx-div class="pf-row">
				<hx-button type="button" onclick={(e) => details(item, e.currentTarget, true)}
					>+ Comment</hx-button
				>
				<hx-button type="button" onclick={(e) => details(item, e.currentTarget)}>Details</hx-button>
			</hx-div>
		</PlatformCard>
		{#if current}
			<hx-div class="strip" role="group" aria-label="Kind">
				{#each groups as g}
					<hx-button
						type="button"
						aria-pressed={g.kind === current.kind}
						onclick={() => (kind = g.kind)}>{g.kind} {g.n}</hx-button
					>
				{/each}
			</hx-div>
			<hx-div class="pf-row">
				{#each filters as f, i}
					<hx-button type="button" aria-pressed={scope === f} onclick={() => (scope = f)}
						>{['All', 'Shared', 'Only here'][i]}</hx-button
					>
				{/each}
				<hx-button type="button" aria-pressed={work} onclick={() => (work = !work)}
					>Has work</hx-button
				>
				<hx-input
					type="search"
					class="proj-find"
					aria-label="Find a part"
					placeholder="Find a part"
					bind:value={query}
				/>
			</hx-div>
			<hx-div class="cards">
				{#each list as row (row.part.id)}
					{@const partMeta = commitBuild?.parts?.[row.part.id]}
					<PartCard
						part={row.part}
						commit={partMeta?.commit}
						build={partMeta?.build}
						onOpen={(trigger) => onOpen(row.part, trigger)}
					/>
				{:else}
					<EmptyMessage
						text={scope === 'only' && current.kind !== 'Adapters' && !work && !query
							? 'All ' +
								current.kind.toLowerCase() +
								' here are shared with another platform. What is only for ' +
								p.name +
								' is under Adapters.'
							: scope === 'shared' && !query && !work
								? 'No ' +
									current.kind.toLowerCase() +
									' here are shared. Each one is only for ' +
									p.name +
									'.'
								: 'No match.'}
					/>
				{/each}
			</hx-div>
		{:else}<EmptyMessage text="Nothing runs here yet." />{/if}
	{/if}
</hx-section>

<style>
	.pf-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
		gap: var(--hx-space-12);
		margin-bottom: var(--hx-space-14);
	}
</style>
