<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		id,
		label,
		number,
		status,
		open,
		loading = false
	}: {
		id: string;
		label: string;
		number: number | null;
		status: string;
		open: () => void;
		loading?: boolean;
	} = $props();
	const count = $derived(
		number !== null && Number.isSafeInteger(number) && number >= 0 ? number : null
	);
</script>

<hx-button
	type="button"
	class="oh-tile"
	data-part="NumberTile" data-harness-component="number-tile"
	data-home-tile={id}
	disabled={loading}
	aria-busy={loading}
	onclick={open}
>
	{#if loading}
		<hx-span class="oh-tile-wait"></hx-span><hx-span>Loading</hx-span>
	{:else}
		<hx-span>{label}</hx-span>
		<hx-strong>{count ?? '—'}</hx-strong>
		<hx-span class="oh-status">{count === null ? 'Unavailable' : status}</hx-span>
	{/if}
</hx-button>

<style>
	.oh-tile-wait {
		width: 14px;
		height: 14px;
		border: var(--hx-border-medium, 2px) solid currentColor;
		border-top-color: transparent;
		border-radius: var(--hx-radius-pill);
	}
</style>
