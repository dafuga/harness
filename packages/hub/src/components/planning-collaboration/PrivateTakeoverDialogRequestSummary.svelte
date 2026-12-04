<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		site: 'for openai.com on daniel-primary-mbp',
		title: 'Rotate OpenAI key',
		detail: 'Password for Personal account'
	};
</script>

<script lang="ts">
	import RequestCard from '../shared-primitives/RequestCard.svelte';

	let { site, title, detail }: { site: string; title: string; detail: string } = $props();
</script>

<hx-section
	class="request-summary"
	data-harness-component="private-takeover-dialog-request-summary"
>
	<hx-p class="request-summary__site">{site}</hx-p>
	<RequestCard {title} {detail} />
</hx-section>

<style>
	.request-summary {
		display: block;
		box-sizing: border-box;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	.request-summary__site {
		display: block;
		box-sizing: border-box;
		margin: 0 0 14px;
		color: var(--hx-color-chip-grey-text);
		font-size: 15px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}

	.request-summary :global(.request-card__icon) {
		color: var(--hx-color-primary-ink);
	}

	@media (max-width: 600px) {
		.request-summary {
			padding: 0 18px;
		}

		.request-summary__site {
			line-height: 18px;
		}

		.request-summary :global(.request-card .card-frame.card) {
			gap: 13px;
			padding: 0;
			background: transparent;
			border: 0;
			border-radius: 0;
		}

		.request-summary :global(.request-card__title) {
			display: block;
			box-sizing: border-box;
			align-self: stretch;
			width: 100%;
			padding: 13px 14px;
			border: 1px solid var(--hx-color-chip-grey);
			border-radius: 14px;
			line-height: 18px;
		}

		.request-summary :global(.request-card__detail) {
			box-sizing: border-box;
			width: 100%;
			height: 58px;
			gap: 22px;
			padding: 14px;
			border: 1px solid var(--hx-color-ask-line);
			border-radius: 14px;
			background: var(--hx-color-primary-soft);
		}

		.request-summary :global(.request-card__text) {
			line-height: 18px;
		}
	}
</style>
