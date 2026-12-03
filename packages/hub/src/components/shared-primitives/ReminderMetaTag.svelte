<script module lang="ts">
	export const example = {
		label: 'Atlas · Weekly'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<span class="reminder-meta-tag">{label}</span>

<style>
	.reminder-meta-tag {
		display: inline-block;
		max-width: 100%;
		font-size: 0.75rem;
		line-height: 1.25;
		color: var(--hx-text-muted, inherit);
		overflow-wrap: anywhere;
	}
</style>
