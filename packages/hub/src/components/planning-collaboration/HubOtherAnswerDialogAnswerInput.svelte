<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Your answer', placeholder: 'Write your answer…' };
</script>

<script lang="ts">
	import AnswerTextarea from '../shared-primitives/AnswerTextarea.svelte';

	let { label, placeholder }: { label: string; placeholder: string } = $props();
</script>

<hx-section data-harness-component="hub-other-answer-dialog-answer-input">
	<hx-div class="answer-field">
		<hx-span class="answer-label">{label}</hx-span>
		<AnswerTextarea {label} {placeholder} />
	</hx-div>
</hx-section>

<style>
	.answer-field {
		box-sizing: border-box;
		display: block;
		width: 472px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
	}

	.answer-label {
		display: block;
		margin: 0 0 8px;
		padding: 0;
		color: var(--hx-color-chip-grey-text);
		font-size: 14px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.answer-field {
			width: 100%;
		}

		.answer-label {
			margin-bottom: 7px;
			line-height: 20px;
		}

		.answer-field :global(textarea) {
			width: 100%;
			height: 350px;
		}
	}
</style>
