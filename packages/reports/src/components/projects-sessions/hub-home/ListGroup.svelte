<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	let {
		title,
		label,
		open,
		end,
		status,
		empty,
		foot,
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
		children?: Snippet;
	} = $props();
</script>

<hx-section
	class="oh-group"
	data-part="ListGroup"
	data-harness-component="list-group"
	aria-label={title}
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
	{#if children}{@render children()}{:else if empty}<EmptyMessage kind="empty" text={empty} />{/if}
	{#if foot}{@render foot()}{/if}
</hx-section>
