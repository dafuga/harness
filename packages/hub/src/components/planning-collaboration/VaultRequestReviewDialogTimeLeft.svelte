<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2chy7r7uoh -->
<script module lang="ts">
	export const example = { label: 'Time left', value: '42s' };
</script>

<script lang="ts">
	import LabelValuePair from '../shared-primitives/LabelValuePair.svelte';

	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div data-harness-component="vault-request-review-dialog-time-left" class="time-left">
	<LabelValuePair {label} {value} />
</hx-div>

<style>
	.time-left {
		box-sizing: border-box;
		width: 100%;
		max-width: 630px;
		height: 34px;
		margin: 0;
		padding: var(--hx-space-12) 0 0 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	/* LabelValuePair stacks its label over its value; this row lays them side by side. */
	.time-left :global(.lvp) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 21px;
	}

	.time-left :global(.lvp-label) {
		flex-shrink: 0;
		height: 17px;
		line-height: 17px;
	}

	.time-left :global(.lvp-value) {
		box-sizing: border-box;
		flex-shrink: 0;
		height: auto;
		margin-top: 0;
		padding: var(--hx-space-2) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-rec);
		line-height: 17px;
		color: var(--hx-color-warning-ink);
	}

	/* Phone artboard: the countdown is plain text, not a pill. */
	@media (max-width: 600px) {
		.time-left :global(.lvp-value) {
			padding: 0;
			border-radius: 0;
			background: transparent;
			color: var(--hx-color-text);
		}
	}
</style>
