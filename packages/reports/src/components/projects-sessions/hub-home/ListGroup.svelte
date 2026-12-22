<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import StateBox from './StateBox.svelte';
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
	{#if notice?.error || notice?.loading}
		<StateBox {notice} />
	{:else if children}{@render children()}{:else if empty}<StateBox {empty} />{/if}
	{#if foot}{@render foot()}{/if}
</hx-section>

<style>
	@media (max-width: 760px) {
		:global(.oh-page) .oh-group:has(:global(.state-box)) {
			padding: var(--hx-space-14);
		}
	}
</style>
