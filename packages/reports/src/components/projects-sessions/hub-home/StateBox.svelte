<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import type { ListNotice } from './listRow.types';
	let {
		notice,
		empty,
		small = false
	}: {
		/** Loading or failed; leave out to say the part is empty. */
		notice?: ListNotice;
		/** Said when there is nothing to show. */
		empty?: string;
		/** A part too low for the box says it in one line. */
		small?: boolean;
	} = $props();
</script>

<hx-div class="state-box">
	{#if notice?.loading}
		<hx-div class="state-wait" data-small={small} role="status" aria-label="Loading">
			<hx-span></hx-span><hx-span></hx-span><hx-span></hx-span>
		</hx-div>
	{:else if small}
		<hx-span class="state-line">{notice?.error ? 'Could not load' : empty}</hx-span>
	{:else if notice?.error}
		<EmptyMessage title="Could not load" text={notice.error} retry={notice.retry} />
	{:else}
		<EmptyMessage title={empty} />
	{/if}
</hx-div>

<style>
	.state-wait span {
		display: block;
		width: 90%;
		height: 14px;
		border-radius: var(--hx-radius-sheet);
		background: color-mix(in srgb, currentColor 18%, transparent);
	}
	.state-wait span:first-child {
		width: 45%;
		height: 18px;
	}
	.state-wait span:last-child {
		width: 75%;
	}
	.state-wait[data-small='true'] span {
		display: none;
	}
	.state-wait[data-small='true'] span:first-child {
		display: block;
		width: 60%;
		height: 14px;
	}
	.state-box :global([data-part='EmptyMessage']) {
		gap: 0;
		padding-inline: var(--hx-space-18);
	}
	.state-box :global([data-part='EmptyMessage'] h3) {
		margin: 0;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-compact);
	}
	.state-box :global([data-part='EmptyMessage'] p) {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
	}
	.state-box :global([data-part='EmptyMessage'] button) {
		min-height: 40px;
		margin: 0;
		padding: 0 var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--bubble, var(--hx-color-surface-raised));
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
	}
	@media (min-width: 761px) {
		.state-box :global([data-part='EmptyMessage'] button) {
			min-height: 32px;
		}
	}
	.state-line {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
	}
</style>
