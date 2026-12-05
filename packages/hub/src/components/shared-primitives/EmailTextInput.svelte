<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let {
		id,
		name,
		value,
		label,
		required,
		onvalueinput
	}: {
		id: string;
		name: string;
		value: string;
		label: string;
		required: boolean;
		onvalueinput?: (value: string) => void;
	} = $props();

	function handleInput(event: Event) {
		onvalueinput?.((event.currentTarget as HTMLInputElement).value);
	}
</script>

<hx-input-email
	class="email-text-input"
	data-harness-component="email-text-input"
	{id}
	{name}
	{value}
	aria-label={label}
	{required}
	autocomplete="email"
	spellcheck="false"
	oninput={onvalueinput ? handleInput : undefined}
/>

<style>
	.email-text-input {
		box-sizing: border-box;
		width: min(100%, 470px);
		height: 44px;
		margin: 0;
		padding: 0 var(--hx-space-12);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font: inherit;
	}

	.email-text-input:focus-visible {
		outline: 2px solid var(--hx-color-primary);
		outline-offset: 2px;
	}
</style>
