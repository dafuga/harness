<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Type the code shown on the new device',
		fieldName: 'Type the code shown on the new device Type the code shown on the new device',
		helper: 'Only approve if you just signed in on that device.'
	};
</script>

<script lang="ts">
	import ApprovalCodeInput from '../shared-primitives/ApprovalCodeInput.svelte';

	let {
		label,
		fieldName,
		helper
	}: {
		label: string;
		fieldName: string;
		helper: string;
	} = $props();
</script>

<hx-section
	class="approval-code-entry"
	data-harness-component="new-device-access-dialog-approval-code-entry"
>
	<hx-span class="phone-label">{label}</hx-span>
	<hx-div class="code-field code-desktop">
		<ApprovalCodeInput placeholder={label} ariaLabel={fieldName} />
	</hx-div>
	<hx-div class="code-field code-phone">
		<ApprovalCodeInput placeholder={label} ariaLabel={label} />
	</hx-div>
	{helper}
</hx-section>

<style>
	.approval-code-entry {
		box-sizing: border-box;
		display: block;
		width: 550px;
		max-width: 100%;
		margin: 0;
		padding: 14px 16px;
		border: 1px solid var(--hx-color-ask-line);
		border-radius: var(--hx-radius);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-weight: 400;
		line-height: 18px;
	}

	.code-field {
		display: block;
		margin: 0 0 10px;
	}

	.phone-label {
		display: none;
		font-size: var(--hx-type-size-sm);
		font-weight: 600;
		line-height: 17px;
		color: var(--hx-color-text);
	}

	.code-phone {
		display: none;
	}

	@media (max-width: 600px) {
		.approval-code-entry {
			width: 100%;
			padding: 14px 15px;
			line-height: 16px;
		}

		.phone-label {
			display: block;
			margin: 0 0 12px;
		}

		.code-desktop {
			display: none;
		}

		.code-phone {
			display: block;
		}

		.code-phone :global(.approval-code-input) {
			width: 100%;
			min-width: 0;
			height: 50px;
		}
	}
</style>
