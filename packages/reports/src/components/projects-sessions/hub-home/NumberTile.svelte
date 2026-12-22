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
	data-part="NumberTile"
	data-harness-component="number-tile"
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
	:global(.oh-page .oh-tile[data-part='NumberTile']:disabled) {
		opacity: var(--hx-opacity-full);
		cursor: default;
	}
	:global(.oh-page .oh-tile[data-part='NumberTile'][aria-busy='true'] > span) {
		font-size: var(--hx-type-size-sm);
	}
	:global(.oh-page .oh-tile[data-part='NumberTile'][aria-busy='true']) {
		display: grid;
		align-content: center;
		min-height: calc(var(--hx-space-96) + var(--hx-space-18));
	}
	:global(.oh-page .oh-tile[data-part='NumberTile']) {
		background: var(--hx-color-surface-raised);
	}
	:global(.oh-page .oh-tile[data-part='NumberTile'] > span) {
		line-height: var(--hx-style-leading-normal);
		font-size: var(--hx-type-size-base);
	}
	:global(.oh-page .oh-tile[data-part='NumberTile'] > .oh-status) {
		font-size: var(--hx-type-size-compact-plus);
	}
	:global(.oh-page .oh-tile[data-part='NumberTile'] > strong) {
		font-size: var(--hx-type-size-stat);
		line-height: var(--hx-style-leading-compact);
	}
	.oh-tile-wait {
		margin: var(--hx-space-2);
		width: 14px;
		height: 14px;
		border: var(--hx-border-thick) solid currentColor;
		border-top-color: transparent;
		border-radius: var(--hx-radius-pill);
	}
	@media (max-width: 719px) {
		:global(.oh-page .oh-tile[data-part='NumberTile'][aria-busy='true']) {
			min-height: 110px;
		}
	}
</style>
