<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ztrw7lxtnk -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='work-dialog'] {
			align-items: flex-start;
			gap: var(--hx-space-12);
			padding: var(--hx-space-18) var(--hx-space-20) var(--hx-space-12);
			border: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='work-dialog'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.page-header[data-variant='work-dialog'] .page-header-subtitle {
			margin: var(--hx-space-4) 0 0;
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-regular);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		.page-header[data-variant='work-dialog'] .work-dialog-close {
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
			color: var(--hx-color-text-dialog);
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		.page-header[data-variant='work-dialog'] .work-dialog-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text-dialog);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='work-dialog'] {
				gap: var(--hx-space-12);
				padding: var(--hx-space-16) var(--hx-space-16) 0;
			}
			.page-header[data-variant='work-dialog'] .page-header-title {
				font-size: var(--hx-type-size-xl);
			}
			.page-header[data-variant='work-dialog'] .page-header-subtitle {
				margin-top: var(--hx-space-2);
				font-size: var(--hx-type-size-compact);
			}
			.page-header[data-variant='work-dialog'] .work-dialog-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-large);
			}
			.page-header[data-variant='work-dialog'] .work-dialog-close svg {
				width: var(--hx-space-18);
				height: var(--hx-space-18);
			}
		}
	}
</style>
