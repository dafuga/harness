<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		id,
		label,
		number,
		status,
		open
	}: { id: string; label: string; number: number | null; status: string; open: () => void } =
		$props();
	const count = $derived(
		number !== null && Number.isSafeInteger(number) && number >= 0 ? number : null
	);
</script>

<hx-button
	type="button"
	class="oh-tile"
	data-part="NumberTile" data-harness-component="number-tile"
	data-home-tile={id}
	onclick={open}
>
	<hx-span>{label}</hx-span>
	<hx-strong>{count ?? '—'}</hx-strong>
	<hx-span class="oh-status">{count === null ? 'Unavailable' : status}</hx-span>
</hx-button>
