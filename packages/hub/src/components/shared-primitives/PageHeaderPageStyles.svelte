<!-- @harness-tier molecule -->
<!-- @harness-uid u_k3efdgz3cf -->
<script lang="ts"></script>

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='agents-dialog'] {
			align-items: center;
			gap: var(--hx-space-16);
			padding: var(--hx-space-16) var(--hx-space-20) var(--hx-space-16) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
			.page-header-copy {
			display: flex;
			flex-direction: row;
			align-items: baseline;
			gap: var(--hx-space-14);
		}
		[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
			.page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: 650;
			line-height: var(--hx-space-24);
			letter-spacing: normal;
			white-space: nowrap;
		}
		[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
			.page-header-subtitle {
			margin: 0;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-regular);
			line-height: normal;
			letter-spacing: normal;
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'].page-header[data-variant='plans-page'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='plans-page']
			.page-header-actions {
			gap: var(--hx-space-10);
		}
		[data-harness-component='page-header'].page-header[data-variant='plans-page']
			.page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-tight);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		[data-harness-component='page-header'].page-header[data-variant='plans-page']
			.page-header-subtitle {
			margin: var(--hx-space-2) 0 0;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-regular);
			line-height: var(--hx-style-leading-snug);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'] .plans-new {
			box-sizing: content-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			gap: var(--hx-space-6);
			height: var(--hx-space-32);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0 var(--hx-space-14);
			border: var(--hx-border-thin) solid var(--hx-color-primary-line-strong);
			border-radius: var(--hx-radius-small);
			background: var(--hx-color-primary-fill);
			color: var(--hx-color-text);
			font-family: inherit;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-semibold);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			cursor: pointer;
		}
		[data-harness-component='page-header'] .plans-new svg {
			display: block;
			flex: none;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'] .plans-close {
			box-sizing: content-box;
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
			background: var(--hx-color-background);
			border: var(--hx-border-thin) solid var(--hx-color-info-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		[data-harness-component='page-header'] .plans-close svg {
			display: block;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-chip-grey-text);
		}
		[data-harness-component='page-header'] .agents-close {
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			flex: none;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		[data-harness-component='page-header'] .agents-close svg {
			display: block;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-chip-grey-text);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='plans-page'] {
				gap: var(--hx-space-12);
				padding: var(--hx-space-12) var(--hx-space-16);
				border-bottom: 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='plans-page']
				.page-header-actions {
				gap: var(--hx-space-6);
			}
			[data-harness-component='page-header'].page-header[data-variant='agents-dialog'] {
				align-items: flex-start;
				gap: var(--hx-space-12);
				padding: var(--hx-space-8) var(--hx-space-16) var(--hx-space-12);
				border-bottom: 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
				.page-header-copy {
				display: block;
			}
			[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
				.page-header-title {
				font-size: var(--hx-space-22);
				font-weight: var(--hx-style-weight-bold);
				line-height: var(--hx-space-28);
				white-space: normal;
			}
			[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
				.page-header-subtitle {
				margin-top: var(--hx-space-2);
				font-size: var(--hx-space-14);
				line-height: var(--hx-space-20);
				white-space: normal;
			}
			[data-harness-component='page-header'].page-header[data-variant='agents-dialog']
				.agents-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-large);
				border-color: var(--hx-color-border);
				background: var(--hx-color-option);
			}
		}
	}
</style>
