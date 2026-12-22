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
	.state-line {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
	}
</style>
