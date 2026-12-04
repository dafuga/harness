<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		value: '',
		label: 'Email',
		marker: '*',
		required: true
	};
</script>

<script lang="ts">
	import EmailTextInput from '../shared-primitives/EmailTextInput.svelte';
	/** Field plumbing, not page content: the design shows no id or name. */
	const id = 'email';
	const name = 'email';
	let {
		value,
		label,
		marker,
		required,
		onvalueinput
	}: {
		value: string;
		label: string;
		marker: string;
		required: boolean;
		onvalueinput?: (value: string) => void;
	} = $props();
</script>

<hx-div class="email-field" data-harness-component="hub-invite-dialog-email-field">
	<hx-label class="email-label" for={id}
		>{label}<hx-span class="required-marker" aria-hidden="true"> {marker}</hx-span></hx-label
	>
	<EmailTextInput {id} {name} {value} {label} {required} {onvalueinput} />
</hx-div>

<style>
	.email-field {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-4);
		box-sizing: border-box;
		width: 100%;
		max-width: 472px;
	}

	.email-label {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 16px;
		color: var(--hx-color-text-dialog);
	}

	.required-marker {
		color: var(--hx-color-error-ink);
	}

	/* Phone artboard: the textbox takes the full body width at 50px tall. */
	@media (max-width: 600px) {
		.email-field {
			gap: var(--hx-space-8);
		}

		.email-field :global(.email-text-input) {
			width: 100%;
			height: 50px;
		}
	}
</style>
