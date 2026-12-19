<script module lang="ts">
	export const example = {
		snapshot: {
			project: 'Harness',
			source: 'live' as const,
			counts: { pages: 1, components: 1, factories: 1, completeFactories: 1 },
			pages: [
				{
					name: 'HubProjectFactoriesPage',
					kind: 'page' as const,
					group: 'pages',
					path: 'packages/hub/src/built/pages/HubProjectFactoriesPage.svelte',
					status: 'Live' as const,
					usedBy: ['HubExplorePartsPage']
				}
			],
			components: [
				{
					name: 'CardFrame',
					kind: 'component' as const,
					group: 'shared-primitives',
					path: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
					status: 'Live' as const,
					usedBy: ['HubRemindersPage']
				}
			],
			factories: [
				{
					name: 'ExplorerFactory',
					summary: 'Supplies live project exploration data.',
					group: 'hub-operations' as const,
					status: 'Complete' as const,
					stepCount: 5,
					usedBy: ['HubProjectFactoriesPage']
				}
			]
		},
		initialTab: 'factories' as const
	};
</script>

<script lang="ts">
	import type { LiveProjectPartsSnapshot } from '../../lib/explorer/readLiveProjectParts.types';
	import ExplorePartDetail from '../components/explorer/ExplorePartDetail.svelte';
	import HubProjectFactoriesPage from './HubProjectFactoriesPage.svelte';
	import { resolveHubPart } from './hubPartAliases';

	type ExploreTab = 'pages' | 'components' | 'factories';

	let {
		snapshot,
		initialTab = 'factories',
		initialSelected = null
	}: {
		snapshot: LiveProjectPartsSnapshot;
		initialTab?: ExploreTab;
		initialSelected?: string | null;
	} = $props();

	let tabOverride = $state<ExploreTab | null>(null);
	let selectedOverride = $state<string | null | undefined>(undefined);
	let activeTab = $derived(tabOverride ?? initialTab);
	let selectedName = $derived(selectedOverride === undefined ? initialSelected : selectedOverride);

	let activeList = $derived(activeTab === 'pages' ? snapshot.pages : snapshot.components);
	let selectedFactoryLookup = $derived(
		activeTab === 'factories' && selectedName
			? resolveHubPart(snapshot.factories, 'factory', selectedName)
			: null
	);
	let selectedUiPartLookup = $derived(
		activeTab !== 'factories' && selectedName
			? resolveHubPart(activeList, activeTab === 'pages' ? 'page' : 'component', selectedName)
			: null
	);
	let selectedFactory = $derived(
		selectedFactoryLookup?.status === 'resolved' ? selectedFactoryLookup.part : null
	);
	let selectedUiPart = $derived(
		selectedUiPartLookup?.status === 'resolved' ? selectedUiPartLookup.part : null
	);
	let selectionIssue = $derived.by(() => {
		const lookup = activeTab === 'factories' ? selectedFactoryLookup : selectedUiPartLookup;
		return lookup && lookup.status !== 'resolved' ? lookup : null;
	});

	function switchTab(next: ExploreTab) {
		tabOverride = next;
		selectedOverride = null;
	}
</script>

<div class="exp-wrap">
	{#if activeTab === 'factories'}
		<HubProjectFactoriesPage
			project={snapshot.project}
			factories={snapshot.factories}
			onSelectTab={switchTab}
			onSelectFactory={(name) => (selectedOverride = name)}
		/>
	{:else}
		<main class="exp-main" aria-label="{snapshot.project} {activeTab}">
			<header class="exp-head">
				<p class="exp-crumb">Projects / {snapshot.project} / Parts / {activeTab}</p>
				<h1>{activeTab === 'pages' ? 'Pages' : 'Components'}</h1>
				<nav class="exp-tabs" aria-label="Project parts">
					{#each [['pages', 'Pages'], ['components', 'Components'], ['factories', 'Factories']] as const as [id, label] (id)}
						<button
							type="button"
							class="exp-tab"
							aria-current={activeTab === id ? 'page' : undefined}
							onclick={() => switchTab(id)}
						>
							{label}
						</button>
					{/each}
				</nav>
			</header>

			<div class="exp-grid">
				{#each activeList as item (item.path)}
					<button type="button" class="exp-card" onclick={() => (selectedOverride = item.name)}>
						{#if item.screenshots?.desktop}
							<img
								class="exp-thumb"
								src={item.screenshots.desktop}
								alt="{item.name} dark preview"
							/>
						{/if}
						<div class="exp-card-top">
							<strong>{item.name}</strong>
							<span class="exp-pill">{item.status}</span>
						</div>
						<p class="exp-meta">{item.group} · {item.path}</p>
						<p class="exp-meta">
							Used by: {item.usedBy.length > 0 ? item.usedBy.join(', ') : 'Top-level route'}
						</p>
					</button>
				{/each}
			</div>
		</main>
	{/if}

	{#if selectedFactory}
		<aside class="exp-detail" aria-label="{selectedFactory.name} details">
			<h2>{selectedFactory.name}</h2>
			<p>{selectedFactory.summary}</p>
			<p class="exp-meta">
				Status: {selectedFactory.status} · Steps: {selectedFactory.stepCount} · Used by:
				{selectedFactory.usedBy.join(', ') || 'Not recorded'}
			</p>
			{#if selectedFactory.contract}
				<p class="exp-meta">
					Inputs: {selectedFactory.contract.inputs.join(', ') || 'None'} · Outputs:
					{selectedFactory.contract.outputs.join(', ') || 'None'}
				</p>
				<p class="exp-meta">
					States: {selectedFactory.contract.states.join(', ') || 'Default'} · Errors:
					{selectedFactory.contract.errors.join(', ') || 'None declared'}
				</p>
			{/if}
		</aside>
	{:else if selectedUiPart}
		<ExplorePartDetail part={selectedUiPart} />
	{:else if selectionIssue}
		<aside class="exp-detail" role="status" aria-label="Part lookup unavailable">
			{#if selectionIssue.status === 'ambiguous'}
				<h2>Ambiguous part name: {selectionIssue.query}</h2>
				<p class="exp-meta">
					{selectionIssue.reason === 'app-server-ambiguity'
						? 'Specify the App or Server factory name.'
						: 'Multiple registered parts match this name.'}
					Candidates: {selectionIssue.candidates.join(', ')}
				</p>
			{:else}
				<h2>Part not found: {selectionIssue.query}</h2>
				<p class="exp-meta">No registered part matches this name in {activeTab}.</p>
			{/if}
		</aside>
	{/if}
</div>

<style>
	.exp-wrap {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-16);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.exp-main {
		display: grid;
		min-width: 0;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
	}
	.exp-head h1 {
		margin: var(--hx-space-4) 0 var(--hx-space-12);
		font-size: var(--hx-type-size-2xl);
	}
	.exp-crumb {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
	}
	.exp-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-4);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.exp-tab {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid transparent;
		border-bottom: 0;
		border-radius: var(--hx-radius-small) var(--hx-radius-small) 0 0;
		background: transparent;
		color: var(--hx-color-text-supporting);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.exp-tab[aria-current='page'] {
		color: var(--hx-color-primary-ink);
		background: var(--hx-color-surface-card);
		border-color: var(--hx-color-border);
	}
	.exp-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: var(--hx-space-14);
	}
	.exp-card,
	.exp-detail {
		display: grid;
		align-content: start;
		min-width: 0;
		gap: var(--hx-space-8);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		text-align: left;
	}
	.exp-card {
		cursor: pointer;
	}
	.exp-thumb {
		width: 100%;
		aspect-ratio: 16 / 10;
		object-fit: cover;
		object-position: top;
		border-radius: var(--hx-radius-small);
		border: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.exp-card-top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--hx-space-8);
		min-width: 0;
	}
	.exp-card-top strong {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.exp-pill {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.exp-meta {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
		overflow-wrap: anywhere;
	}
</style>
