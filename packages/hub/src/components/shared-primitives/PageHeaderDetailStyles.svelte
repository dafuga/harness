<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_aw5ke3crow -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='computer-detail'] {
			align-items: flex-start;
			padding: var(--hx-space-22) var(--hx-space-26) var(--hx-space-16);
			border-top: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='computer-detail'] .page-header-copy {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--hx-space-8);
		}
		.page-header[data-variant='computer-detail'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-copy);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.page-header[data-variant='computer-detail'] .page-header-status {
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			gap: var(--hx-space-8);
			padding: var(--hx-space-3) var(--hx-space-10);
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-chip-grey);
			color: var(--hx-color-text-paused);
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-semibold);
			line-height: var(--hx-style-leading-copy);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.page-header[data-variant='computer-detail'] .page-header-status svg {
			display: block;
			flex: none;
			width: var(--hx-space-10);
			height: var(--hx-space-10);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='computer-detail'] .page-header-copy {
				gap: var(--hx-space-4);
			}
			.page-header[data-variant='computer-detail'] .page-header-title {
				font-size: var(--hx-type-size-lg);
				line-height: var(--hx-style-leading-compact);
				white-space: normal;
			}
			.page-header[data-variant='computer-detail'] .page-header-status {
				gap: var(--hx-space-6);
				min-height: var(--hx-space-24);
				padding: var(--hx-space-2) var(--hx-space-10);
			}
		}
		.page-header[data-variant='new-project-dialog'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-24);
			border-radius: 0;
			border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='new-project-dialog'] .page-header-title {
			font-size: var(--hx-type-size-lg);
			font-weight: 650;
			line-height: normal;
			letter-spacing: normal;
			white-space: nowrap;
		}
		:where(.page-header) .new-project-close {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			border: 0;
			border-radius: 0;
			background: transparent;
			color: var(--hx-color-text-muted);
			cursor: pointer;
		}
		:where(.page-header) .new-project-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text-muted);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='new-project-dialog'] {
				align-items: center;
				padding: var(--hx-space-12) var(--hx-space-12) 0 var(--hx-space-20);
				border-bottom: 0;
			}
			.page-header[data-variant='new-project-dialog'] .page-header-title {
				font-size: var(--hx-type-size-xl);
				font-weight: var(--hx-style-weight-bold);
				line-height: var(--hx-space-28);
			}
			:where(.page-header) .new-project-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-pill);
			}
			:where(.page-header) .new-project-close svg {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
			}
		}
	}
</style>
