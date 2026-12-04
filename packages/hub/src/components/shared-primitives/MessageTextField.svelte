<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Message Chief of Staff...',
		placeholder: 'Message Chief of Staff...'
	};
</script>

<script lang="ts">
	let {
		label,
		placeholder,
		value = $bindable(''),
		onInput
	}: {
		label: string;
		placeholder: string;
		value?: string;
		onInput?: (value: string) => void;
	} = $props();

	function typed(event: Event) {
		value = (event.currentTarget as HTMLInputElement).value;
		onInput?.(value);
	}
</script>

<hx-input-text
	class="message-text-field"
	data-harness-component="message-text-field"
	aria-label={label}
	{placeholder}
	{value}
	autocomplete="off"
	spellcheck="false"
	oninput={typed}
/>

<style>
	.message-text-field {
		box-sizing: border-box;
		display: block;
		width: min(100%, 540px);
		height: 36px;
		margin: 0;
		padding: 0 var(--hx-space-4);
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: var(--hx-type-size-sm);
	}

	/* The design's placeholder reads lighter than the full muted token, so the named secondary opacity lightens it. */
	.message-text-field::placeholder {
		color: var(--hx-color-text-muted);
		opacity: var(--hx-opacity-secondary);
	}

	.message-text-field:focus-visible {
		outline: 2px solid var(--hx-color-primary);
		outline-offset: 2px;
	}
</style>
