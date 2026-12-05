<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		decisionKind: '{decision kind}',
		optionLabel: '{option label}',
		optionEffect: '{option effect}'
	};
</script>

<script lang="ts">
	let {
		decisionKind,
		optionLabel,
		optionEffect
	}: { decisionKind: string; optionLabel: string; optionEffect: string } = $props();
</script>

<hx-section data-harness-component="hub-confirm-answer-dialog-decision-summary">
	<hx-div class="question-block">
		<hx-p class="question">
			This is a <hx-span class="kind">{decisionKind}</hx-span> decision. Answer
			<hx-span class="option-label">{optionLabel}</hx-span>?
		</hx-p>
		<hx-div class="effect">
			<hx-svg
				class="effect-icon"
				width="14"
				height="14"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
				aria-hidden="true"
			>
				<hx-svg-circle cx="8" cy="8" r="6.2" />
				<hx-svg-path d="M8 7.2v4" />
				<hx-svg-circle cx="8" cy="4.9" r=".5" fill="currentColor" />
			</hx-svg>
			<hx-span class="effect-text">{optionEffect}</hx-span>
		</hx-div>
	</hx-div>
</hx-section>

<style>
	.question-block {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0;
		padding: 0;
	}

	.question {
		margin: 0;
		padding: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 1.55;
		letter-spacing: normal;
		color: var(--hx-color-text-dialog);
	}

	.kind {
		font-weight: 600;
		color: var(--hx-color-text-dialog);
	}

	.option-label {
		font-weight: 600;
		color: var(--hx-color-info-ink);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.effect {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		box-sizing: border-box;
		margin: 0;
		padding: 10px 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-chip-grey-text);
		font-size: 13px;
		font-weight: 400;
		line-height: 1.5;
		letter-spacing: normal;
	}

	.effect-icon {
		display: block;
		flex: none;
		width: 14px;
		height: 14px;
		margin: 2px 0 0 0;
		padding: 0;
		color: var(--hx-color-text-muted);
	}

	.effect-text {
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.5;
		letter-spacing: normal;
		color: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.question {
			font-size: 15px;
			line-height: 1.5;
		}

		.kind,
		.option-label {
			font-size: inherit;
		}

		.effect-text {
			font-size: 15px;
			line-height: 1.5;
		}

		.effect {
			border-color: var(--hx-color-option-line);
			background: var(--hx-color-option);
		}
	}
</style>
