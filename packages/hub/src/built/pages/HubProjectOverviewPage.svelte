<script module lang="ts">
	export const example = {
		project: 'Harness',
		summary: 'Autonomous build factories, shared UI components, and live Explore documentation.',
		counts: { pages: 12, components: 26, factories: 24, completeFactories: 22 },
		mainPages: [
			{
				name: 'HubTasksDuetPage',
				label: 'Tasks',
				status: 'Live' as const,
				detail: 'Duet-style split list & task detail for mobile and desktop.'
			},
			{
				name: 'HubProjectFactoriesPage',
				label: 'Factories',
				status: 'Live' as const,
				detail: 'All active Hub operation and build-pipeline factories.'
			},
			{
				name: 'HubExplorePartsPage',
				label: 'Explore',
				status: 'Live' as const,
				detail: 'Pages, components, declared contracts, and dark previews.'
			},
			{
				name: 'HubHomePage',
				label: 'Home',
				status: 'Live' as const,
				detail: 'Live overview counts for tasks, reminders, projects, and agents.'
			},
			{
				name: 'HubSettingsPage',
				label: 'Settings',
				status: 'Live' as const,
				detail: 'Work/Personal task split toggle, notifications, and devices.'
			},
			{
				name: 'HubVaultPage',
				label: 'Vault',
				status: 'Live' as const,
				detail: 'Redacted sign-in approval queue and device pairing.'
			}
		],
		featuredFactories: [
			{
				name: 'ExplorerFactory',
				status: 'Complete',
				usedBy: 'HubExplorePartsPage, HubProjectFactoriesPage'
			},
			{ name: 'TasksFactory', status: 'Complete', usedBy: 'HubTasksDuetPage' },
			{ name: 'FeedbackFactory', status: 'Complete', usedBy: 'FeedbackWidget' },
			{ name: 'UIBuildFactory', status: 'Complete', usedBy: 'Harness CLI' }
		]
	};
</script>

<script lang="ts">
	let {
		project = 'Harness',
		summary = 'Autonomous build factories, shared UI components, and live Explore documentation.',
		counts,
		mainPages = [],
		featuredFactories = [],
		onOpenTab,
		onOpenPage
	}: {
		project?: string;
		summary?: string;
		counts: { pages: number; components: number; factories: number; completeFactories: number };
		mainPages?: Array<{ name: string; label: string; status: string; detail?: string }>;
		featuredFactories?: Array<{ name: string; status: string; usedBy: string }>;
		onOpenTab?: (tab: 'pages' | 'components' | 'factories') => void;
		onOpenPage?: (name: string) => void;
	} = $props();
</script>

<main class="po" aria-label="{project} overview">
	<header class="po-head">
		<div>
			<p class="po-crumb">Projects / {project}</p>
			<div class="po-title-row">
				<h1>{project}</h1>
				<span class="po-pill">Active</span>
			</div>
			<p class="po-sub">{summary}</p>
		</div>
		<div class="po-actions">
			<button type="button" class="po-btn" onclick={() => onOpenTab?.('pages')}>Explore parts</button>
			<button type="button" class="po-btn po-btn-primary" onclick={() => onOpenTab?.('factories')}>
				View factories
			</button>
		</div>
	</header>

	<section class="po-counts" aria-label="Project parts counts">
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('pages')}>
			<span class="po-stat-num">{counts.pages}</span>
			<span class="po-stat-label">Pages · all live</span>
		</button>
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('components')}>
			<span class="po-stat-num">{counts.components}</span>
			<span class="po-stat-label">Components · shared UI</span>
		</button>
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('factories')}>
			<span class="po-stat-num">{counts.factories}</span>
			<span class="po-stat-label">Factories · {counts.completeFactories} complete</span>
		</button>
	</section>

	<section class="po-section" aria-label="Main pages">
		<h2>Main pages</h2>
		{#if mainPages.length === 0}
			<p class="po-empty">No pages registered yet.</p>
		{:else}
			<div class="po-grid">
				{#each mainPages as item (item.name)}
					<button type="button" class="po-card" onclick={() => onOpenPage?.(item.name)}>
						<div class="po-card-top">
							<strong>{item.label}</strong>
							<span class="po-pill">{item.status}</span>
						</div>
						{#if item.detail}
							<p class="po-desc">{item.detail}</p>
						{/if}
						<span class="po-meta">{item.name}</span>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	{#if featuredFactories.length > 0}
		<section class="po-section" aria-label="Active factories">
			<h2>Active factories</h2>
			<div class="po-grid">
				{#each featuredFactories as fac (fac.name)}
					<button type="button" class="po-card" onclick={() => onOpenTab?.('factories')}>
						<div class="po-card-top">
							<strong>{fac.name}</strong>
							<span class="po-pill">{fac.status}</span>
						</div>
						<span class="po-meta">Used by: {fac.usedBy}</span>
					</button>
				{/each}
			</div>
		</section>
	{/if}
</main>

<style>
	.po {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-24);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.po-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--hx-space-16);
	}
	.po-title-row {
		display: flex;
		align-items: center;
		gap: var(--hx-space-10);
		margin-top: var(--hx-space-4);
	}
	.po-head h1 {
		margin: 0;
		font-size: var(--hx-type-size-3xl);
	}
	.po-sub {
		margin: var(--hx-space-8) 0 0;
		max-width: 42rem;
		font-size: var(--hx-type-size-base);
		color: var(--hx-color-text-muted);
	}
	.po-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
	}
	.po-btn {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.po-btn-primary {
		border-color: transparent;
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.po-crumb {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
	}
	.po-counts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--hx-space-12);
	}
	.po-stat,
	.po-card {
		display: grid;
		align-content: start;
		gap: var(--hx-space-6);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}
	.po-stat-num {
		font-size: var(--hx-type-size-stat);
		font-weight: var(--hx-style-weight-bold);
	}
	.po-stat-label {
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
	.po-section {
		display: grid;
		gap: var(--hx-space-12);
	}
	.po-section h2 {
		margin: 0;
		font-size: var(--hx-type-size-lg);
	}
	.po-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: var(--hx-space-12);
	}
	.po-card-top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.po-pill {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.po-desc {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-supporting);
	}
	.po-meta,
	.po-empty {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
