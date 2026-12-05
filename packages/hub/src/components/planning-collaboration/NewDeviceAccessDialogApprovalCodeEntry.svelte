<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_sqcmmgsty7 -->
<script module lang="ts">
	export const example = {
		label: 'Type the code shown on the new device',
		fieldName: 'Type the code shown on the new device Type the code shown on the new device',
		helper: 'Only approve if you just signed in on that device.'
	};
</script>

<script lang="ts">
	import ApprovalCodeInput from '../shared-primitives/ApprovalCodeInput.svelte';

	const helperId = 'new-device-access-code-help';

	let {
		label,
		fieldName,
		helper,
		value = '',
		disabled = false,
		oninput
	}: {
		label: string;
		fieldName: string;
		helper: string;
		value?: string;
		disabled?: boolean;
		oninput?: (value: string) => void;
	} = $props();
</script>

<hx-section
	class="approval-code-entry"
	data-harness-component="new-device-access-dialog-approval-code-entry"
>
	<hx-span class="phone-label">{label}</hx-span>
	<hx-div class="code-field">
		<ApprovalCodeInput
			placeholder={label}
			ariaLabel={fieldName}
			numeric
			describedBy={helperId}
			{value}
			{disabled}
			{oninput}
		/>
	</hx-div>
	<hx-span id={helperId} class="helper">{helper}</hx-span>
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

	.helper {
		display: block;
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

		.code-field :global(.approval-code-input) {
			width: 100%;
			min-width: 0;
			height: 50px;
		}

		.code-field :global(.approval-code-input::placeholder) {
			color: transparent;
		}
	}
</style>
