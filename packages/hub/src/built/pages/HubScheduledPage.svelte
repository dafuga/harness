<!-- @harness-view overview -->
<script module lang="ts">
	export const example = {
		runs: [
			{ id: 's1', title: 'Nightly verification sweep', cadence: 'Daily 02:00', status: 'Active' }
		]
	};
</script>

<script lang="ts">
	export interface ScheduledRow {
		id: string;
		title: string;
		cadence: string;
		status: string;
	}

	let {
		runs = [],
		onOpenChat
	}: {
		runs?: ScheduledRow[];
		onOpenChat?: (id: string) => void;
	} = $props();
</script>

<main class="hx-page" aria-label="Scheduled">
	<h1>Scheduled</h1>
	<section class="hx-card" aria-label="Scheduled runs">
		{#if runs.length === 0}
			<p class="hx-empty">No scheduled runs configured.</p>
		{:else}
			{#each runs as run (run.id)}
				<div class="hx-row">
					<div class="hx-row-copy">
						<strong>{run.title}</strong>
						<span class="hx-muted">{run.cadence} · {run.status}</span>
					</div>
					<button type="button" class="hx-sec" onclick={() => onOpenChat?.(run.id)}>
						Open chat
					</button>
				</div>
			{/each}
		{/if}
	</section>
</main>

<style>
	.hx-page {
		display: grid;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hx-page h1 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
	}
	.hx-card {
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
	}
	.hx-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		padding: var(--hx-space-14) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-row:last-child {
		border-bottom: 0;
	}
	.hx-row-copy {
		display: grid;
		gap: var(--hx-space-2);
	}
	.hx-sec {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-secondary);
		background: transparent;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-muted,
	.hx-empty {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
	.hx-empty {
		padding: var(--hx-space-16);
	}
</style>
