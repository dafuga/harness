<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children?: Snippet } = $props();
</script>

<hx-section class="labeled-form-row" data-harness-component="labeled-form-row">
	{@render children?.()}
</hx-section>

<style>
	.labeled-form-row {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-8);
		width: 100%;
		min-width: 0;
		padding: 0;
	}
</style>
