<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		summary,
		shell = false,
		embedded = false,
		search = $bindable(''),
		placeholder,
		children
	}: {
		title: string;
		summary?: string;
		shell?: boolean;
		embedded?: boolean;
		search?: string;
		placeholder?: string;
		children?: Snippet;
	} = $props();
</script>

<hx-header
	class={shell ? 'hs-page-head' : 'head'}
	data-part="PageHeader"
	data-harness-component={embedded ? undefined : 'page-header'}
>
	{#if !embedded}
		{#if shell}<hx-h1 class="hs-page-title">{title}</hx-h1>{:else}<hx-div
				><hx-h1>{title}</hx-h1><hx-p class="sub">{summary}</hx-p></hx-div
			>{/if}
	{/if}
	{#if placeholder}<hx-label class="find"
			><hx-svg viewBox="0 0 24 24" aria-hidden="true"
				><hx-svg-circle cx="11" cy="11" r="6.5" /><hx-svg-path d="m16 16 4.2 4.2" /></hx-svg
			><hx-input
				type="search"
				aria-label={placeholder}
				{placeholder}
				autocomplete="off"
				value={search}
				oninput={(e: Event) => (search = (e.currentTarget as HTMLInputElement).value)}
			/></hx-label
		>{/if}
	{@render children?.()}
</hx-header>
