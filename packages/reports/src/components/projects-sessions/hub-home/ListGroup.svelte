<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		title,
		label,
		open,
		children
	}: { title: string; label?: string; open?: () => void; children: Snippet } = $props();
</script>

<hx-section class="oh-group" data-part="ListGroup" data-harness-component="list-group" aria-label={title}>
	<hx-div class="oh-group-head">
		<hx-h2>{title}</hx-h2>
		{#if open}<hx-button class="oh-link" type="button" onclick={open}
				>{label ?? 'Open all'}</hx-button
			>{/if}
	</hx-div>
	{@render children()}
</hx-section>
