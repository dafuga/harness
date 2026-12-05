<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ffjyoerxo6 -->
<script module lang="ts">
	export const example = {
		heading: 'Required verification code',
		inputLabel: 'One-time code'
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import VerificationCodeInput from '../shared-primitives/VerificationCodeInput.svelte';

	let { heading, inputLabel }: { heading: string; inputLabel: string } = $props();
</script>

<hx-section
	class="code-section"
	data-harness-component="vault-request-review-dialog-required-verification-code"
>
	<hx-div class="code-heading">
		<SectionHeading label={heading} />
	</hx-div>
	<hx-div class="code-field">
		<hx-span class="field-label">{inputLabel}</hx-span>
		<VerificationCodeInput label={inputLabel} />
	</hx-div>
</hx-section>

<style>
	.code-section {
		display: block;
		margin: 0;
		padding: 0;
	}

	.code-heading {
		display: block;
		margin: 0 0 12px;
	}

	.code-heading :global(h2) {
		width: max-content;
		height: 16px;
		margin: 0;
		font-size: 13px;
		font-weight: 700;
		line-height: 16px;
		color: var(--hx-color-text);
	}

	.code-field {
		display: block;
		margin: 0;
	}

	.field-label {
		display: none;
	}

	@media (max-width: 600px) {
		.code-heading :global(h2) {
			height: 18px;
			font-size: 15px;
			line-height: 18px;
		}

		.field-label {
			display: block;
			height: 16px;
			margin: 0 0 8px;
			font-size: 13px;
			line-height: 16px;
			color: var(--hx-color-text);
		}

		.code-field :global(.verification-code-input) {
			width: 100%;
			height: 46px;
		}
	}
</style>
