<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_xojcloocn7 -->
<script module lang="ts">
	export const example = {
		text: '3 running · hidden on their Macs'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-p class="running-count-summary" data-harness-component="private-browsers-running-count-summary"
	>{text}</hx-p
>

<style>
	.running-count-summary {
		margin: 4px 0 0;
		padding: 0;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.4;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.running-count-summary {
			margin: 0;
			line-height: normal;
		}
	}
</style>
