<!-- @harness-tier molecule -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_2aiclyytdr -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import ListRow from '../projects-sessions/hub-home/ListRow.svelte';
	let { name, status, children }: { name: string; status: string; children: Snippet } = $props();
</script>

{#snippet actions()}
	<hx-span class="device-actions">{@render children()}</hx-span>
{/snippet}

<hx-li class="device-row">
	<ListRow title={name} quietLine={status} {actions} />
</hx-li>

<style>
	.device-row {
		display: block;
		min-height: 52px;
		padding: var(--hx-space-10) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.device-row :global(.li) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-6) var(--hx-space-16);
	}
	.device-row :global(.t) {
		display: grid;
		gap: var(--hx-space-2);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.device-row :global(.sub),
	.device-actions {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
	.device-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8) var(--hx-space-12);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.device-actions :global(button) {
		min-height: 44px;
		margin: 0;
		color: var(--hx-color-text);
	}
</style>
