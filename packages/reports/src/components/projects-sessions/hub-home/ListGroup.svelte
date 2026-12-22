<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { ListNotice } from './listRow.types';
	let {
		title,
		label,
		open,
		end,
		status,
		empty,
		foot,
		notice,
		children
	}: {
		title?: string;
		label?: string;
		open?: () => void;
		/** Sits beside the heading, such as a status label. */
		end?: Snippet;
		/** A line under the heading, such as which commit to tap next. */
		status?: string;
		/** Said when there are no rows. */
		empty?: string;
		foot?: Snippet;
		notice?: ListNotice;
		children?: Snippet;
	} = $props();
</script>

<hx-section
	class="oh-group"
	data-part="ListGroup"
	data-harness-component="list-group"
	aria-label={title}
	aria-busy={notice?.loading}
>
	{#if title}
		<hx-div class="oh-group-head">
			<hx-h2>{title}</hx-h2>
			{#if end}{@render end()}{/if}
			{#if open}<hx-button class="oh-link" type="button" onclick={open}
					>{label ?? 'Open all'}</hx-button
				>{/if}
		</hx-div>
	{/if}
	{#if status}<hx-p class="list-group-status" role="status">{status}</hx-p>{/if}
	{#if notice?.error}
		<EmptyMessage title="Could not load" text={notice.error} retry={notice.retry} />
	{:else if notice?.loading}
		<hx-div class="list-group-wait" role="status" aria-label="Loading">
			<hx-span></hx-span><hx-span></hx-span><hx-span></hx-span>
		</hx-div>
	{:else if children}{@render children()}{:else if empty}<EmptyMessage title={empty} />{/if}
	{#if foot}{@render foot()}{/if}
</hx-section>

<style>
	.list-group-wait span {
		display: block;
		width: 75%;
		height: 14px;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
	}
	.list-group-wait span:first-child {
		width: 45%;
		height: 18px;
	}
	.list-group-wait span:nth-child(2) {
		width: 90%;
	}
</style>
