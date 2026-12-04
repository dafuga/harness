<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_rzoha2mrvb -->
<script module lang="ts">
	export const example = {
		placeholder: 'Type the code shown on the new device',
		ariaLabel: 'Type the code shown on the new device Type the code shown on the new device'
	};
</script>

<script lang="ts">
	let {
		placeholder,
		ariaLabel,
		value = '',
		numeric = false,
		describedBy,
		disabled = false,
		oninput
	}: {
		placeholder: string;
		ariaLabel: string;
		value?: string;
		numeric?: boolean;
		describedBy?: string;
		disabled?: boolean;
		oninput?: (value: string) => void;
	} = $props();
</script>

<hx-input-text
	class="approval-code-input"
	data-harness-component="approval-code-input"
	{placeholder}
	aria-label={ariaLabel}
	aria-describedby={describedBy}
	autocomplete="one-time-code"
	spellcheck="false"
	inputmode={numeric ? 'numeric' : undefined}
	maxlength={numeric ? 6 : undefined}
	{value}
	{disabled}
	oninput={(event) => oninput?.((event.currentTarget as HTMLInputElement).value)}
/>

<style>
	.approval-code-input {
		box-sizing: border-box;
		display: block;
		width: 516px;
		max-width: 100%;
		height: 46px;
		margin: 0;
		padding: 0 var(--hx-space-14);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-md);
		font-weight: 400;
	}

	.approval-code-input::placeholder {
		color: var(--hx-color-text-muted);
		opacity: var(--hx-opacity-secondary);
	}

	.approval-code-input:focus-visible {
		outline: 2px solid var(--hx-color-accent);
		outline-offset: 2px;
	}

	.approval-code-input:disabled {
		opacity: var(--hx-opacity-secondary);
	}
</style>
