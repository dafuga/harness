<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { text: '45s' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="countdown-badge" data-harness-component="countdown-badge">{text}</hx-span>

<style>
	.countdown-badge {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 52px;
		min-width: 0;
		height: 25px;
		min-height: 0;
		margin: 0;
		padding: 3px 12px 3px 12px;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		color: var(--hx-color-primary-ink);
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 999px;
	}
</style>
