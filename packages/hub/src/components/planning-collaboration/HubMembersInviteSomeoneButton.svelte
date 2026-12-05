<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_c5hwfxmkjh -->
<script module lang="ts">
	export const example = { label: 'Invite someone' };
</script>

<script lang="ts">
	import PrimaryActionButton from '../shared-primitives/PrimaryActionButton.svelte';

	let {
		label,
		onActivate,
		ariaHaspopup
	}: {
		label: string;
		onActivate?: (event: MouseEvent) => void;
		ariaHaspopup?: 'dialog';
	} = $props();
</script>

<hx-div
	class="hub-members-invite-someone-button"
	data-harness-component="hub-members-invite-someone-button"
>
	<PrimaryActionButton {label} {onActivate} {ariaHaspopup} />
</hx-div>

<style>
	.hub-members-invite-someone-button {
		display: inline-block;
		margin: 0;
		padding: 0;
	}

	@media (max-width: 600px) {
		.hub-members-invite-someone-button :global(.primary-action-button) {
			width: 167px;
			height: 44px;
			border-radius: 12px;
			font-size: 15px;
			font-weight: 700;
		}
	}
</style>
