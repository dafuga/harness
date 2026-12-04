<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Create invitation' };
</script>

<script lang="ts">
	import CreateInvitationButton from '../shared-primitives/CreateInvitationButton.svelte';

	let {
		label,
		onclick,
		disabled = false,
		type = 'button'
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
		disabled?: boolean;
		type?: 'button' | 'submit';
	} = $props();
</script>

<hx-footer
	class="create-invitation-footer"
	data-harness-component="hub-invite-dialog-create-invitation-footer"
>
	<CreateInvitationButton {label} {onclick} {disabled} {type} />
</hx-footer>

<style>
	.create-invitation-footer {
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		justify-content: flex-end;
		width: 100%;
		max-width: 518px;
		margin: 0;
		padding: 16px 24px 20px 24px;
		border-top: 1px solid var(--hx-color-option-line);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.create-invitation-footer :global(button.create-invitation-button) {
		flex: none;
	}

	@media (max-width: 600px) {
		.create-invitation-footer {
			padding: 16px 20px 24px 20px;
			border-top: 0;
		}

		.create-invitation-footer :global(button.create-invitation-button) {
			width: 100%;
			height: 52px;
			line-height: 52px;
		}
	}
</style>
