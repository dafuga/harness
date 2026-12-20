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
</script>

<hx-button type="button" data-part="NumberTile" class="oh-tile" data-home-tile={id} onclick={open}>
	<hx-span>{label}</hx-span>
	<hx-strong>{number ?? '—'}</hx-strong>
	<hx-span class="oh-status">{number === null ? 'Unavailable' : status}</hx-span>
</hx-button>
