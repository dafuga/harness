<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'One notification covers every open decision. It is sent when a new one appears, then every 15 minutes while any stays open.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-p
	class="intro-description"
	data-harness-component="hub-notification-settings-dialog-intro-description">{text}</hx-p
>

<style>
	.intro-description {
		margin: 0;
		padding: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		color: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.intro-description {
			font-size: 15px;
		}
	}
</style>
