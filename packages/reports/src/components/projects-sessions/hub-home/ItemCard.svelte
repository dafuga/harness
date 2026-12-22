<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './ItemCard.css';
	import type { Snippet } from 'svelte';
	import EmptyMessage from './EmptyMessage.svelte';

	let {
		title,
		quiet,
		selected = false,
		loading = false,
		error,
		onRetry,
		onOpen,
		picture,
		head,
		labels,
		buttons
	}: {
		title: string;
		/** One quiet line under the title. */
		quiet?: string;
		selected?: boolean;
		loading?: boolean;
		/** Says the card could not load. */
		error?: string;
		onRetry?: () => void;
		onOpen?: (event: MouseEvent) => void;
		picture?: Snippet;
		head?: Snippet;
		labels?: Snippet;
		buttons?: Snippet;
	} = $props();
</script>

<hx-article class="item-card" data-part="ItemCard" data-selected={selected}>
	{#if loading}
		<EmptyMessage kind="loading" text="Loading…" />
	{:else if error}
		<EmptyMessage kind="failed" text={error} retry={onRetry} />
	{:else}
		{#if picture}{@render picture()}{/if}
		{#if head}<hx-div class="item-card-row">{@render head()}</hx-div>{/if}
		{#if onOpen}
			<hx-button type="button" class="item-card-title" onclick={onOpen}
				><hx-strong>{title}</hx-strong></hx-button
			>
		{:else}<hx-strong>{title}</hx-strong>{/if}
		{#if quiet}<hx-span class="item-card-quiet">{quiet}</hx-span>{/if}
		{#if labels}<hx-div class="item-card-row">{@render labels()}</hx-div>{/if}
		{#if buttons}<hx-div class="item-card-row">{@render buttons()}</hx-div>{/if}
	{/if}
</hx-article>
