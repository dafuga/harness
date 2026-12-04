<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ieiek35ozv -->
<script module lang="ts">
	/** Example data that reproduces the approved Pairing instructions crop. */
	export const example = {
		text: 'Open Harness on a device you already use; it will ask you to type this code.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-section data-harness-component="new-device-code-pairing-instructions">
	<hx-p class="pairing-instructions-text">{text}</hx-p>
</hx-section>

<style>
	.pairing-instructions-text {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		line-height: 1.5;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.pairing-instructions-text {
			max-width: 100%;
			white-space: normal;
		}
	}
</style>
