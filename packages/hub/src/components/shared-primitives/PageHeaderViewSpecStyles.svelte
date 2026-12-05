<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_cqpnhfm36n -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='view-spec-dialog'] {
			align-items: center;
			padding: var(--hx-space-16) var(--hx-space-24);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='view-spec-dialog'] .page-header-title {
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-copy);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.page-header[data-variant='view-spec-dialog'] .page-header-subtitle {
			margin: var(--hx-space-2) 0 0;
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-regular);
			line-height: var(--hx-style-leading-copy);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		.page-header[data-variant='view-spec-dialog'] .view-spec-close {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: var(--hx-space-32);
			min-height: var(--hx-space-32);
			margin: 0;
			padding: 0;
			font-family: inherit;
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-regular);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			color: var(--hx-color-text-dialog);
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		@media (max-width: 600px) {
			.page-header[data-variant='view-spec-dialog'] {
				align-items: flex-start;
				gap: var(--hx-space-12);
				padding: var(--hx-space-16);
				border-top: 0;
				border-right: 0;
				border-left: 0;
			}
			.page-header[data-variant='view-spec-dialog'] .page-header-subtitle {
				margin: 0;
				font-size: var(--hx-type-size-compact);
				white-space: normal;
			}
			.page-header[data-variant='view-spec-dialog'] .view-spec-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				min-width: var(--hx-space-44);
				min-height: var(--hx-space-44);
				font-size: var(--hx-type-size-2xl);
				border-radius: var(--hx-radius-large);
			}
		}
	}
</style>
