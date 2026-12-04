<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** Example data that reproduces the approved Page heading and account crop. */
	export const example = {
		heading: 'Enter this code on your iPhone or Mac',
		accountLabel: 'Personal account'
	};
</script>

<script lang="ts">
	import MainHeading from '../shared-primitives/MainHeading.svelte';

	let { heading, accountLabel }: { heading: string; accountLabel: string } = $props();
</script>

<hx-section
	class="heading-and-account"
	data-harness-component="new-device-code-page-heading-and-account"
>
	<MainHeading {heading} />
	<hx-p class="account-label">{accountLabel}</hx-p>
</hx-section>

<style>
	.heading-and-account {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin: 0;
		padding: 0;
	}

	.account-label {
		margin: 7px 0 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.heading-and-account {
			align-items: stretch;
			padding: 0 20px;
			box-sizing: border-box;
		}

		.heading-and-account :global(.main-heading-title) {
			width: 100%;
			height: auto;
			line-height: 33.5px;
			white-space: normal;
		}

		.account-label {
			margin-top: 9px;
			text-align: left;
		}
	}
</style>
