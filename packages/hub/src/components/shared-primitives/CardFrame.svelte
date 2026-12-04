<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ojypl7vd5g -->
<script module lang="ts">
	export const example = {
		appearance: 'card' as const
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		appearance = 'card',
		children
	}: {
		appearance?: 'card' | 'phone' | 'row';
		children?: Snippet;
	} = $props();
</script>

<hx-div class="card-frame {appearance}" data-harness-component="card-frame">
	{@render children?.()}
</hx-div>

<style>
	.card-frame {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 14px 16px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		color: var(--hx-color-text);
	}

	.card-frame.phone {
		padding: 14px;
		border-radius: 12px;
	}

	.card-frame.row {
		padding: 16px 20px;
		border-radius: 12px;
	}
</style>
