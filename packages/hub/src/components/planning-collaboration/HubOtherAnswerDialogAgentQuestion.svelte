<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		question: "The agent's question"
	};
</script>

<script lang="ts">
	let { question }: { question: string } = $props();
</script>

<hx-p class="ask" data-harness-component="hub-other-answer-dialog-agent-question">{question}</hx-p>

<style>
	.ask {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 16px 18px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 12px;
		color: var(--hx-color-text-dialog);
		font-family: inherit;
		font-size: 16px;
		font-weight: 500;
		line-height: 24px;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	@media (max-width: 600px) {
		.ask {
			padding: 14px 16px;
			border-radius: 14px;
			font-size: 15px;
			font-weight: 400;
			line-height: 22px;
		}
	}
</style>
