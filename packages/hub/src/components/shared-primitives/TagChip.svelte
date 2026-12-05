<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_dmhh5vrrhi -->
<script module lang="ts">
	export const example = { label: 'Healthy', tone: 'success' };
</script>

<script lang="ts">
	let { label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' } = $props();
</script>

<hx-span class="tag-chip" data-tone={tone} data-harness-component="tag-chip">{label}</hx-span>

<style>
	.tag-chip {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
		white-space: nowrap;
	}
	.tag-chip[data-tone='success'] {
		color: var(--hx-color-success-ink);
	}
</style>
