<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_syrwikd4j7 -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='confirm-answer-dialog'] {
			align-items: center;
			justify-content: flex-start;
			gap: var(--hx-space-10);
			padding: var(--hx-space-20) var(--hx-space-24) var(--hx-space-4);
			border-bottom: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-mark {
			box-sizing: border-box;
			display: flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			border: var(--hx-border-thin) solid var(--hx-color-ask-line);
			border-radius: var(--hx-radius-small);
			background: var(--hx-color-primary-soft);
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-mark svg {
			display: block;
			flex: none;
			width: var(--hx-space-16);
			height: var(--hx-space-16);
			color: var(--hx-color-primary-ink);
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-title {
			margin: 0;
			font-size: calc((var(--hx-type-size-base) + var(--hx-type-size-lg)) / 2);
			font-weight: var(--hx-style-weight-bold);
			line-height: 1.3;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		@media (max-width: 600px) {
			.page-header[data-variant='confirm-answer-dialog'] {
				padding: var(--hx-space-8) var(--hx-space-20) 0;
			}
			.page-header[data-variant='confirm-answer-dialog'] .page-header-mark {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
				border: 0;
				border-radius: 0;
				background: transparent;
			}
			.page-header[data-variant='confirm-answer-dialog'] .page-header-mark svg {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
			}
			.page-header[data-variant='confirm-answer-dialog'] .page-header-title {
				font-size: var(--hx-type-size-xl);
			}
		}
		.page-header[data-variant='other-answer-dialog'] {
			align-items: flex-start;
			padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='other-answer-dialog'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-xl);
			font-weight: 650;
			line-height: var(--hx-space-26);
			letter-spacing: normal;
			white-space: nowrap;
		}
		@media (max-width: 600px) {
			.page-header[data-variant='other-answer-dialog'] {
				padding: var(--hx-space-16) var(--hx-space-20) var(--hx-space-12);
				border-bottom: 0;
			}
			.page-header[data-variant='other-answer-dialog'] .page-header-title {
				font-weight: var(--hx-style-weight-bold);
			}
		}
	}
</style>
