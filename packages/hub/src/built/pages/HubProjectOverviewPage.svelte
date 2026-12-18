<script module lang="ts">
	export const example = {
		project: 'Harness',
		counts: { pages: 4, components: 18, factories: 24, completeFactories: 22 },
		mainPages: [
			{ name: 'HubTasksDuetPage', label: 'Tasks', status: 'Live' as const },
			{ name: 'HubProjectFactoriesPage', label: 'Factories', status: 'Live' as const },
			{ name: 'HubRemindersPage', label: 'Reminders', status: 'Live' as const }
		]
	};
</script>

<script lang="ts">
	let {
		project = 'Harness',
		counts,
		mainPages = [],
		onOpenTab,
		onOpenPage
	}: {
		project?: string;
		counts: { pages: number; components: number; factories: number; completeFactories: number };
		mainPages?: Array<{ name: string; label: string; status: string }>;
		onOpenTab?: (tab: 'pages' | 'components' | 'factories') => void;
		onOpenPage?: (name: string) => void;
	} = $props();
</script>

<main class="po" aria-label="{project} overview">
	<header class="po-head">
		<p class="po-crumb">Projects / {project}</p>
		<h1>{project}</h1>
	</header>

	<section class="po-counts" aria-label="Project parts counts">
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('pages')}>
			<span class="po-stat-num">{counts.pages}</span>
			<span class="po-stat-label">Pages</span>
		</button>
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('components')}>
			<span class="po-stat-num">{counts.components}</span>
			<span class="po-stat-label">Components</span>
		</button>
		<button type="button" class="po-stat" onclick={() => onOpenTab?.('factories')}>
			<span class="po-stat-num">{counts.factories}</span>
			<span class="po-stat-label">Factories ({counts.completeFactories} complete)</span>
		</button>
	</section>

	<section class="po-pages" aria-label="Main pages">
		<h2>Main pages</h2>
		{#if mainPages.length === 0}
			<p class="po-empty">No pages registered yet.</p>
		{:else}
			<div class="po-grid">
				{#each mainPages as page (page.name)}
					<button type="button" class="po-card" onclick={() => onOpenPage?.(page.name)}>
						<strong>{page.label}</strong>
						<span class="po-meta">{page.name} · {page.status}</span>
					</button>
				{/each}
			</div>
		{/if}
	</section>
</main>

<style>
	.po {
		display: grid;
		gap: var(--hx-space-24);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.po-head h1 {
		margin: var(--hx-space-4) 0 0;
		font-size: var(--hx-type-size-2xl);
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
	.po-stat {
		display: grid;
		gap: var(--hx-space-4);
		min-height: var(--hx-space-76);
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
	.po-pages {
		display: grid;
		gap: var(--hx-space-12);
	}
	.po-pages h2 {
		margin: 0;
		font-size: var(--hx-type-size-lg);
	}
	.po-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--hx-space-12);
	}
	.po-card {
		display: grid;
		gap: var(--hx-space-6);
		min-height: var(--hx-space-64);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}
	.po-meta,
	.po-empty {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
