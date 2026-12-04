<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { tone: 'error' };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		tone = 'default',
		flush = false,
		children
	}: {
		tone?: 'default' | 'error' | 'warning';
		flush?: boolean;
		children?: Snippet;
	} = $props();
</script>

<hx-div
	data-harness-component="card-frame"
	class="card-frame card-frame--{tone}"
	class:card-frame--flush={flush}
>
	{@render children?.()}
</hx-div>

<style>
	.card-frame {
		box-sizing: border-box;
		height: 100%;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: var(--hx-radius);
		padding: var(--hx-space-16);
	}

	.card-frame--error {
		border-color: var(--hx-color-error-line);
	}

	.card-frame--warning {
		border-color: var(--hx-color-warning-line);
	}

	.card-frame--flush {
		padding: 0;
	}
</style>
