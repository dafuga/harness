<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bjcl5ly7jv -->
<script module lang="ts">
	export const example = {
		heading: 'Latest login · Atlas-Mac',
		summary: 'Latest login: github.com via Atlas-Mac, 2 min ago'
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	let { heading, summary }: { heading: string; summary: string } = $props();
</script>

<hx-section
	class="latest-login"
	aria-label={heading}
	data-harness-component="vault-requests-latest-login"
>
	<hx-div class="head">
		<SectionHeading label={heading} />
	</hx-div>
	<hx-p class="summary">{summary}</hx-p>
</hx-section>

<style>
	.latest-login {
		box-sizing: border-box;
		display: block;
		width: 360px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		overflow: hidden;
	}

	.head {
		box-sizing: border-box;
		padding: 12px 16px;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.head :global(h2) {
		height: 18px;
		font-size: 13px;
		font-weight: 700;
		line-height: 18px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.summary {
		margin: 0;
		padding: 12px 16px;
		font-size: 12px;
		font-weight: 400;
		line-height: 17px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.latest-login {
			width: 100%;
		}

		.head {
			padding: 14px 16px;
		}

		.head :global(h2) {
			font-size: 16px;
			line-height: 18px;
			height: 18px;
		}

		.summary {
			font-size: 13px;
			line-height: 16px;
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>
