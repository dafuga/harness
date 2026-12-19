<!-- @harness-view overview -->
<script module lang="ts">
	export const example = {
		tiles: [
			{ id: 'tasks', label: 'Tasks', count: 4, detail: '1 needs input' },
			{ id: 'reminders', label: 'Reminders', count: 2, detail: '1 due now' },
			{ id: 'projects', label: 'Projects', count: 3, detail: '24 factories' },
			{ id: 'agents', label: 'Agents', count: 2, detail: '1 running' }
		],
		statusLine: 'Connected · Synced just now'
	};
</script>

<script lang="ts">
	export interface HomeTile {
		id: string;
		label: string;
		count: number;
		detail: string;
	}

	let {
		tiles = [],
		statusLine = 'Connected',
		onOpenInbox,
		onSelectTile
	}: {
		tiles?: HomeTile[];
		statusLine?: string;
		onOpenInbox?: () => void;
		onSelectTile?: (id: string) => void;
	} = $props();
</script>

<main class="hx-page" aria-label="Home">
	<header class="hx-page-head">
		<h1>Home</h1>
		<button type="button" class="hx-primary" onclick={onOpenInbox}>Open inbox</button>
	</header>

	<section class="hx-grid" aria-label="Overview">
		{#if tiles.length === 0}
			<p class="hx-empty">No overview items yet.</p>
		{:else}
			{#each tiles as tile (tile.id)}
				<button type="button" class="hx-tile" onclick={() => onSelectTile?.(tile.id)}>
					<span class="hx-tile-top">
						<strong>{tile.label}</strong>
						<span class="hx-count">{tile.count}</span>
					</span>
					<span class="hx-muted">{tile.detail}</span>
				</button>
			{/each}
		{/if}
	</section>

	<p class="hx-status" role="status">{statusLine}</p>
</main>

<style>
	.hx-page {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hx-page-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
	}
	.hx-page-head h1 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
	}
	.hx-primary {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-18);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: var(--hx-space-12);
	}
	.hx-tile {
		display: grid;
		gap: var(--hx-space-6);
		min-height: var(--hx-space-76);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}
	.hx-tile-top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.hx-count {
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
	}
	.hx-muted,
	.hx-status,
	.hx-empty {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
</style>
