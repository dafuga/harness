<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Open Tasks' };
</script>

<script lang="ts">
	let {
		label
	}: {
		/** Visible text of the action, such as Open Tasks, Open Reminders or Open Computers. */
		label: string;
	} = $props();
</script>

<hx-button type="button" data-harness-component="text-action" class="text-action">{label}</hx-button
>

<style>
	.text-action {
		/* The design shows a bare underlined text control: no icon, fill or border. */
		box-sizing: border-box;
		display: inline-flex;
		align-items: flex-start;
		width: auto;
		/* The design text box is 16px tall with the glyphs sitting at its top. */
		height: 16px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		color: var(--hx-color-text-muted);
		cursor: pointer;
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: 1.24;
		text-decoration-line: underline;
		white-space: nowrap;
	}
</style>
