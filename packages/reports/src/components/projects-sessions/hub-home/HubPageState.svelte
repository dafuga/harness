<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	let {
		kind,
		title = '',
		text = '',
		retry
	}: {
		kind: 'loading' | 'unavailable' | 'empty';
		title?: string;
		text?: string;
		retry?: () => void;
	} = $props();
</script>

{#if kind === 'loading'}
	<hx-p role="status" class="hps-summary">Loading…</hx-p>
	<hx-div class="hps-skel" aria-busy="true" aria-hidden="true">
		{#each Array(6) as _, i (i)}
			<hx-div class="hps-card"></hx-div>
		{/each}
	</hx-div>
{:else if kind === 'unavailable'}
	<hx-div class="hps-error">
		<EmptyMessage
			kind="error"
			title="This page could not load"
			text="The main Mac is not answering. Your tasks are safe."
			{retry}
		/>
	</hx-div>
{:else}
	<hx-div class="hps-empty">
		<EmptyMessage {title} {text} />
	</hx-div>
{/if}

<style>
	.hps-summary {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-snug);
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.hps-skel {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--hx-space-14);
	}
	.hps-card {
		min-height: calc(var(--hx-space-96) + var(--hx-space-24));
		background: var(--hx-color-surface-raised);
		border-radius: var(--hx-radius-sheet);
	}
	.hps-error :global([data-part='EmptyMessage']) {
		justify-items: start;
		text-align: left;
		background: var(--hx-color-surface-raised);
		border-color: var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-xlarge);
		color: var(--oh-muted, var(--hx-color-text-muted));
		padding: var(--hx-space-16);
	}
	@media (max-width: 760px) {
		.hps-skel {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 640px) {
		.hps-empty { margin-top: var(--hx-space-24); }
		.hps-error { margin-top: var(--hx-space-15, 15px); }
		.hps-error :global([data-part='EmptyMessage']) { padding: var(--hx-space-14) var(--hx-space-16); }
	}
</style>
