<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mdfrzjopo4 -->
<script module lang="ts">
	export const example = {
		text: '[stage and planning details]'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-p
	class="stage-details"
	data-harness-component="hub-plan-detail-dialog-stage-and-planning-details">{text}</hx-p
>

<style>
	.stage-details {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 16px 18px;
		background: var(--hx-color-ask);
		border: 1px solid var(--hx-color-option-line);
		border-radius: 10px;
		color: var(--hx-color-text-dialog);
		font-size: 14px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
		/* Rasterise the text like the approved design, which is drawn in a composited layer. */
		will-change: transform;
	}

	@media (max-width: 600px) {
		.stage-details {
			padding: 16px 14px;
		}
	}
</style>
