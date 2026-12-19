<script module lang="ts">
	export const example = {
		project: 'Harness',
		factories: [
			{
				name: 'ExplorerFactory',
				summary:
					'Supplies live project exploration data, real Used by links, and dark screenshots.',
				group: 'hub-operations' as const,
				status: 'Complete' as const,
				stepCount: 5,
				usedBy: ['HubProjectFactoriesPage']
			},
			{
				name: 'UIBuildFactory',
				summary: 'Builds approved UI components and pages in dependency waves.',
				group: 'build-pipeline' as const,
				status: 'Complete' as const,
				stepCount: 12,
				usedBy: ['Harness CLI']
			}
		]
	};
</script>

<script lang="ts">
	import type { ExplorerFactorySummary } from '../../lib/explorer/readLiveProjectParts.types';

	let {
		project = 'Harness',
		factories = [],
		onSelectTab,
		onSelectFactory
	}: {
		project?: string;
		factories: ExplorerFactorySummary[];
		onSelectTab?: (tab: 'pages' | 'components' | 'factories') => void;
		onSelectFactory?: (name: string) => void;
	} = $props();

	let hubOps = $derived(factories.filter((f) => f.group === 'hub-operations'));
	let pipeline = $derived(factories.filter((f) => f.group === 'build-pipeline'));
</script>

<main class="pf" aria-label="{project} factories">
	<nav aria-label="Breadcrumb">
		<ol class="pf-crumb">
			<li>Projects <span aria-hidden="true">/</span></li>
			<li>{project} <span aria-hidden="true">/</span></li>
			<li>Parts <span aria-hidden="true">/</span></li>
			<li aria-current="page">Factories</li>
		</ol>
	</nav>

	<h1 class="pf-title">Factories</h1>

	<nav class="pf-tabs" aria-label="Project parts">
		<button type="button" class="pf-tab" onclick={() => onSelectTab?.('pages')}>Pages</button>
		<button type="button" class="pf-tab" onclick={() => onSelectTab?.('components')}>
			Components
		</button>
		<button
			type="button"
			class="pf-tab"
			aria-current="page"
			onclick={() => onSelectTab?.('factories')}
		>
			Factories
		</button>
	</nav>

	{#each [['Hub operations', hubOps], ['Build pipeline', pipeline]] as const as [heading, list] (heading)}
		<section class="pf-section" aria-label={heading}>
			<h2 class="pf-section-head">
				<span>{heading}</span>
				<span class="pf-count">{list.length}</span>
			</h2>
			{#if list.length === 0}
				<p class="pf-empty">No factories registered in this group.</p>
			{:else}
				<div class="pf-grid">
					{#each list as item (item.name)}
						<button type="button" class="pf-card" onclick={() => onSelectFactory?.(item.name)}>
							<div class="pf-card-top">
								<h3>{item.name}</h3>
								<span class="pf-status" data-status={item.status}>{item.status}</span>
							</div>
							<p class="pf-summary">{item.summary}</p>
							<p class="pf-used">
								Used by: {item.usedBy.length > 0 ? item.usedBy.join(', ') : 'Not recorded'}
							</p>
						</button>
					{/each}
				</div>
			{/if}
		</section>
	{/each}
</main>

<style>
	.pf {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.pf-crumb {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-6);
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
	}
	.pf-title {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		line-height: var(--hx-style-leading-tight);
	}
	.pf-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-4);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.pf-tab {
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
	.pf-tab[aria-current='page'] {
		color: var(--hx-color-primary-ink);
		background: var(--hx-color-surface-card);
		border-color: var(--hx-color-border);
	}
	.pf-section {
		display: grid;
		gap: var(--hx-space-12);
	}
	.pf-section-head {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		margin: 0;
		font-size: var(--hx-type-size-lg);
	}
	.pf-count {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary-soft);
		border: var(--hx-border-thin) solid var(--hx-color-primary-line);
		color: var(--hx-color-primary-ink);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
	}
	.pf-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: var(--hx-space-14);
	}
	.pf-card {
		display: grid;
		align-content: start;
		gap: var(--hx-space-8);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}
	.pf-card-top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--hx-space-8);
	}
	.pf-card-top h3 {
		margin: 0;
		font-size: var(--hx-type-size-base);
	}
	.pf-status {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-chip-grey-text);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pf-status[data-status='Complete'] {
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
	}
	.pf-summary,
	.pf-used,
	.pf-empty {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-supporting);
	}
	.pf-used {
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
