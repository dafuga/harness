<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { approveLabel: 'Approve Sat 09:00', notYetLabel: 'Not yet' };
</script>

<script lang="ts">
	import DecisionActionButton from '../shared-primitives/DecisionActionButton.svelte';

	let {
		approveLabel,
		notYetLabel,
		onApprove,
		onNotYet
	}: {
		approveLabel: string;
		notYetLabel: string;
		onApprove?: () => void;
		onNotYet?: () => void;
	} = $props();
</script>

<hx-div
	class="needs-you-decision-actions"
	data-harness-component="hub-agents-dialog-needs-you-decision-actions"
>
	<DecisionActionButton label={approveLabel} onActivate={onApprove} />
	<DecisionActionButton label={notYetLabel} variant="secondary" onActivate={onNotYet} />
</hx-div>

<style>
	/* Desktop: two adjacent 36px buttons at the top of a 50px row, 10px apart, 24px inline. */
	.needs-you-decision-actions {
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		gap: 10px;
		height: 50px;
		padding: 1px 24px 0;
	}

	/* Phone (390px design): equal-width 44px touch targets, 8px apart, 16px inline. */
	@media (max-width: 600px) {
		.needs-you-decision-actions {
			gap: 8px;
			height: auto;
			padding: 4px 16px 12px;
		}

		.needs-you-decision-actions :global(.decision-action-button) {
			flex: 1 1 0;
			width: auto;
			height: 44px;
		}

		.needs-you-decision-actions :global(.decision-action-button-label) {
			font-size: 14px;
			line-height: 20px;
		}
	}
</style>
