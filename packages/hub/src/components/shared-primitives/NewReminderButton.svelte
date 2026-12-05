<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'New reminder' };
</script>

<script lang="ts">
	let {
		label,
		onclick
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-button class="new-reminder-button" type="button" {onclick}
	><hx-span class="new-reminder-label">{label}</hx-span></hx-button
>

<style>
	.new-reminder-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 117px;
		height: 44px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 18px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 6px;
		background: var(--hx-color-control);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
		white-space: nowrap;
		cursor: pointer;
	}

	.new-reminder-label {
		display: inline-block;
		white-space: nowrap;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
		color: var(--hx-color-text);
	}
</style>
