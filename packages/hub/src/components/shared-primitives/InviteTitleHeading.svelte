<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Invite someone'
	};
</script>

<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<hx-section data-harness-component="invite-title-heading">
	<hx-h2 class="invite-title-heading">{title}</hx-h2>
</hx-section>

<style>
	.invite-title-heading {
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		box-sizing: border-box;
		width: auto;
		height: 24px;
		font-size: 19px;
		font-weight: 650;
		line-height: 24px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
		background: transparent;
	}
</style>
