<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Time left', text: '45s' };
</script>

<script lang="ts">
	import LabelValuePair from '../shared-primitives/LabelValuePair.svelte';
	import CountdownBadge from '../shared-primitives/CountdownBadge.svelte';

	let { label, text }: { label: string; text: string } = $props();
</script>

<hx-section data-harness-component="vault-add-login-dialog-time-left" class="time-left">
	<hx-div class="time-left-row">
		<LabelValuePair {label} value="" />
		<hx-div class="time-left-badge">
			<CountdownBadge {text} />
		</hx-div>
	</hx-div>
</hx-section>

<style>
	.time-left {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		background: transparent;
		border: 0;
	}
	.time-left-row {
		box-sizing: border-box;
		display: block;
		position: relative;
		width: 541px;
		max-width: 100%;
		height: 39px;
		margin: 0;
		padding: 0;
	}
	.time-left-row :global([data-harness-component='label-value-pair']) {
		border-bottom: 0;
	}
	.time-left-badge {
		box-sizing: border-box;
		display: block;
		position: absolute;
		top: 14px;
		right: 1px;
		margin: 0;
		padding: 0;
	}
	@media (max-width: 600px) {
		.time-left-row {
			width: calc(100% - 77px);
			margin-left: 33px;
		}
		.time-left-badge {
			right: 11px;
		}
	}
</style>
