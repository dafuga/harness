<!-- @harness-view overview -->
<script module lang="ts">
	export const example = {
		plans: [
			{
				id: '2195',
				title: 'Polish Harness factories, Explore, and Duet Tasks',
				progress: 'done 6 of 16'
			}
		]
	};
</script>

<script lang="ts">
	export interface PlanRow {
		id: string;
		title: string;
		progress: string;
	}

	let {
		plans = [],
		onOpenSteps
	}: {
		plans?: PlanRow[];
		onOpenSteps?: (id: string) => void;
	} = $props();
</script>

<main class="hx-page" aria-label="Plans">
	<h1>Plans</h1>
	<section class="hx-card" aria-label="Active plans">
		{#if plans.length === 0}
			<p class="hx-empty">No plans recorded yet.</p>
		{:else}
			{#each plans as plan (plan.id)}
				<div class="hx-row">
					<div class="hx-row-copy">
						<strong>{plan.title}</strong>
						<span class="hx-muted">{plan.progress}</span>
					</div>
					<button type="button" class="hx-sec" onclick={() => onOpenSteps?.(plan.id)}>
						Open steps
					</button>
				</div>
			{/each}
		{/if}
	</section>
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
