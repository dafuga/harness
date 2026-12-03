<script module lang="ts">
	/** Example data that reproduces the design crop; every text is replaced by the tester. */
	export const example = { label: 'Atlas · Weekly' };
</script>

<script lang="ts">
	/** Small label in the meta line of a reminder row, e.g. "Due now", "Today 18:00" or "Atlas · Weekly". */
	let { label }: { label: string } = $props();
</script>

<span class="reminder-meta-tag">{label}</span>

<style>
	.reminder-meta-tag {
		display: inline-block;
		font-size: 0.8125rem;
		line-height: 1.4;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}
</style>
