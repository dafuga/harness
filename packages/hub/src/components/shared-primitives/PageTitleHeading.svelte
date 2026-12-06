<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mzxuehtz6r -->
<script module lang="ts">
	export const example = {
		label: 'Harness · Designs'
	};

	export const examples = {
		HubRemindersPage: { label: 'Reminders', variant: 'top-bar' as const }
	};
</script>

<script lang="ts">
	let { label, variant }: { label: string; variant?: 'top-bar' } = $props();
</script>

<hx-section data-harness-component="page-title-heading">
	<hx-h1 class="page-title-heading" data-variant={variant}>{label}</hx-h1>
</hx-section>

<style>
	.page-title-heading {
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		box-sizing: border-box;
		width: 184px;
		height: 24px;
		overflow: visible;
		color: var(--hx-color-text);
		font-size: 18px;
		font-weight: 700;
		line-height: 24px;
		white-space: nowrap;
	}

	/* The top-bar variant: a heading as wide as its text, 27px tall, at weight 600. */
	.page-title-heading[data-variant='top-bar'] {
		width: max-content;
		height: 27px;
		font-weight: 600;
		line-height: 25.2px;
		letter-spacing: normal;
	}
</style>
