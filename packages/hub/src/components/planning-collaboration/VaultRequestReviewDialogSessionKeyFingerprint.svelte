<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fmn52uzujk -->
<script module lang="ts">
	export const example = {
		heading: 'Session key fingerprint',
		fingerprint: 'SHA256:4f:9a:1c:7e:22:b0'
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	let { heading, fingerprint }: { heading: string; fingerprint: string } = $props();
</script>

<hx-section
	class="fingerprint"
	data-harness-component="vault-request-review-dialog-session-key-fingerprint"
>
	<hx-div class="fingerprint-heading">
		<SectionHeading label={heading} />
	</hx-div>
	<hx-div class="fingerprint-value">{fingerprint}</hx-div>
</hx-section>

<style>
	section.fingerprint {
		display: grid;
		gap: var(--hx-space-12);
		justify-items: start;
		margin: 0;
		padding: 0;
	}

	.fingerprint .fingerprint-heading :global(h2) {
		height: 16px;
		font-size: 13px;
		font-weight: 700;
		line-height: 16px;
	}

	.fingerprint-value {
		box-sizing: border-box;
		width: 630px;
		max-width: 100%;
		height: 37px;
		margin: 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 400;
		line-height: 15px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.fingerprint-value {
			box-sizing: content-box;
			width: max-content;
			height: 16px;
			padding: 0;
			border: 0;
			border-radius: 0;
			background: transparent;
			line-height: 16px;
		}
	}
</style>
