<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	let { count = 6, label = 'Loading parts…' }: { count?: number; label?: string } = $props();
</script>

<hx-div class="proj-sk-wrap" data-part="ProjectsPageSkeleton" aria-busy="true">
	<hx-div class="proj-sk-grid" aria-hidden="true">
		{#each Array.from({ length: count }, (_, i) => i) as idx (idx)}
			<hx-div class="proj-sk-card"></hx-div>
		{/each}
	</hx-div>
	<hx-div class="proj-sk-msg">
		<EmptyMessage kind="loading" text={label} />
	</hx-div>
</hx-div>

<style>
	.proj-sk-wrap {
		display: grid;
		gap: var(--hx-space-10);
	}
	.proj-sk-grid {
		display: grid;
		gap: var(--hx-space-14);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
	}
	.proj-sk-card {
		height: 120px;
		border-radius: var(--hx-radius-sheet);
		background: var(--oh-card, var(--hx-color-surface-raised));
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		animation: proj-sk-pulse var(--hx-motion-pulse) var(--hx-motion-ease-in-out) infinite alternate;
	}
	.proj-sk-msg :global([data-part='EmptyMessage']) {
		border: 0;
		padding: var(--hx-space-4);
	}
	@keyframes proj-sk-pulse {
		to {
			opacity: var(--hx-opacity-disabled);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.proj-sk-card {
			animation: none;
		}
	}
</style>
