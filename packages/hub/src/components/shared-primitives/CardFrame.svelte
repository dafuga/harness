<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Needs you',
		count: '3',
		detail: 'Oldest waiting 40 min'
	};
</script>

<script lang="ts">
	import Card from '$shared/explorer-ui/explorer-kit/Card.svelte';

	let {
		label,
		count,
		detail
	}: {
		/** Visible label above the count, such as a state name. */
		label: string;
		/** Visible count shown as the large figure. */
		count: string;
		/** Visible supporting line below the count. */
		detail: string;
	} = $props();
</script>

<Card as="article" variant="card" tone="card-frame" component="card-frame">
	<hx-div class="card-frame-label">{label}</hx-div>
	<hx-div class="card-frame-count">{count}</hx-div>
	<hx-div class="card-frame-detail">{detail}</hx-div>
</Card>

<style>
	:global([data-harness-component='card-frame'].card-frame) {
		box-sizing: border-box;
		width: 182px;
		height: 110px;
		margin: 0;
		padding: 16px 16px 16px 16px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-error-line);
		border-radius: 10px;
		box-shadow: none;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		overflow: hidden;
	}

	.card-frame-label,
	.card-frame-count,
	.card-frame-detail {
		display: block;
		margin: 0;
		padding: 0;
		white-space: nowrap;
		overflow: visible;
	}

	/* Line boxes span y=18 to y=92 (16 + 44 + 14 = 74px); glyph ink sits about 2px inside each line, so the ink covers y=20 to y=90. */
	.card-frame-label {
		margin-top: 1px;
		color: var(--hx-color-text-supporting);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
	}

	.card-frame-count {
		color: var(--hx-color-text);
		font-size: 28px;
		font-weight: 700;
		line-height: 44px;
	}

	.card-frame-detail {
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		line-height: 14px;
	}
</style>
