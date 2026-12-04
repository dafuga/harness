<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy.',
		time: '22:26'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';

	let { text, time }: { text: string; time: string } = $props();
</script>

<hx-div class="message-bubble" data-harness-component="message-bubble">
	<CardFrame>
		<hx-p class="bubble-text">{text}</hx-p>
	</CardFrame>
	<hx-span class="bubble-time">{time}</hx-span>
</hx-div>

<style>
	.message-bubble {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: 100%;
		min-width: min(392px, 100%);
		max-width: 512px;
		min-height: 64px;
		margin: 0;
		padding: 0;
	}

	.message-bubble :global(.card-frame) {
		gap: 0;
		padding: 11px 14px 11px 14px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 12px;
		color: var(--hx-color-text);
	}

	.bubble-text {
		margin: 0;
		padding: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 21px;
		color: var(--hx-color-text);
	}

	.bubble-time {
		display: block;
		margin: 4px 0 0 0;
		padding: 0;
		font-size: 11px;
		font-weight: 400;
		line-height: 14px;
		color: var(--hx-color-text-muted);
	}
</style>
