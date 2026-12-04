<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Rotate OpenAI key',
		detail: 'Password for Personal account'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';

	let { title, detail }: { title: string; detail: string } = $props();
</script>

<hx-div class="request-card" data-harness-component="request-card">
	<CardFrame appearance="card">
		{#snippet children()}
			<hx-span class="request-card__title">{title}</hx-span>
			<hx-div class="request-card__detail">
				<hx-svg
					class="request-card__icon"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					focusable="false"
				>
					<hx-svg-circle cx="8" cy="15" r="4"></hx-svg-circle>
					<hx-svg-path d="M11 12l9-9"></hx-svg-path>
					<hx-svg-path d="M17 6l3 3"></hx-svg-path>
					<hx-svg-path d="M14 9l2 2"></hx-svg-path>
				</hx-svg>
				<hx-span class="request-card__text">{detail}</hx-span>
			</hx-div>
		{/snippet}
	</CardFrame>
</hx-div>

<style>
	.request-card {
		display: block;
		box-sizing: border-box;
		min-width: 0;
		margin: 0;
	}

	.request-card :global(.card-frame.card) {
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 12px;
	}

	.request-card__title {
		display: inline-block;
		box-sizing: border-box;
		align-self: flex-start;
		margin: 0;
		padding: 4px 10px;
		border-radius: 999px;
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-chip-grey-text);
		font-size: 13px;
		font-weight: 700;
		line-height: 18px;
		white-space: nowrap;
	}

	.request-card__detail {
		display: flex;
		box-sizing: border-box;
		align-items: center;
		gap: 8px;
		min-width: 0;
		height: 25px;
		margin: 0;
	}

	.request-card__icon {
		flex: 0 0 18px;
		box-sizing: border-box;
		width: 18px;
		height: 18px;
		margin: 0;
		color: var(--hx-color-text);
	}

	.request-card__text {
		display: inline-block;
		margin: 0;
		color: var(--hx-color-text);
		font-size: 15px;
		font-weight: 700;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
