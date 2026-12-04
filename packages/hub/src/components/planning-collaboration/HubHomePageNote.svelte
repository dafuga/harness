<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Home is the dashboard: each tile opens its page. The board now lives on Tasks, reminders on Reminders and agents on Agents.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-section class="page-note" data-harness-component="hub-home-page-note">
	<hx-span class="page-note-line">
		<hx-span class="page-note-bar" aria-hidden="true"></hx-span>
		<hx-span class="page-note-text">{text}</hx-span>
	</hx-span>
</hx-section>

<style>
	.page-note {
		display: block;
		margin: 24px 0 0;
		padding: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
		box-shadow: none;
	}

	.page-note-line {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 0;
		font-size: 11px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-supporting);
		white-space: nowrap;
	}

	.page-note-bar {
		display: block;
		flex: none;
		width: 3px;
		height: 16px;
		min-width: 3px;
		min-height: 16px;
		margin: 0;
		padding: 0;
		border-radius: 2px;
		background: var(--hx-color-primary-fill);
	}

	.page-note-text {
		display: inline;
		margin: 0;
		padding: 0;
		font-size: 11px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-supporting);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.page-note {
			display: none;
		}
	}
</style>
