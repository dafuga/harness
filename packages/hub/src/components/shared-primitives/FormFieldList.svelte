<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		reminderTitleField,
		areaSelector,
		dateAndTimeFields
	}: {
		reminderTitleField?: Snippet;
		areaSelector?: Snippet;
		dateAndTimeFields?: Snippet;
	} = $props();
</script>

<hx-div class="form-field-list" data-harness-component="form-field-list">
	{@render reminderTitleField?.()}
	{@render areaSelector?.()}
	{@render dateAndTimeFields?.()}
</hx-div>

<style>
	.form-field-list {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-18);
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
	}
</style>
