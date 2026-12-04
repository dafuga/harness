<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type ForwardedInputAttributes = Pick<
		HTMLInputAttributes,
		| 'id'
		| 'placeholder'
		| 'inputmode'
		| 'pattern'
		| 'maxlength'
		| 'autocomplete'
		| 'aria-label'
		| 'aria-describedby'
	>;

	let {
		value = $bindable(''),
		id,
		placeholder,
		inputmode,
		pattern,
		maxlength,
		autocomplete,
		'aria-label': ariaLabel,
		'aria-describedby': ariaDescribedby
	}: { value?: string } & ForwardedInputAttributes = $props();
</script>

<hx-input-text
	class="text-input"
	bind:value
	{id}
	{placeholder}
	{inputmode}
	{pattern}
	{maxlength}
	{autocomplete}
	aria-label={ariaLabel}
	aria-describedby={ariaDescribedby}
	data-harness-component="text-input"
/>

<style>
	.text-input {
		box-sizing: border-box;
		width: var(--hx-text-input-width, 470px);
		height: var(--hx-text-input-height, 42px);
		margin: 0;
		padding: 0px 12px 0px 12px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		font: inherit;
	}
</style>
