<!-- @harness-tier molecule -->
<!-- @harness-uid u_cqdryvgtty -->
<script lang="ts"></script>

<style>
	:global {
		[data-harness-component='page-header'].page-header {
			position: relative;
			box-sizing: border-box;
			display: flex;
			align-items: flex-start;
			justify-content: space-between;
			gap: var(--hx-space-16);
			width: 100%;
			padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18);
			background: var(--hx-color-surface);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'] .page-header-copy {
			flex: 1 1 auto;
			min-width: 0;
		}
		[data-harness-component='page-header'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-snug);
			overflow-wrap: anywhere;
		}
		[data-harness-component='page-header'] .page-header-subtitle {
			margin: var(--hx-space-4) 0 0;
			font-size: var(--hx-type-size-compact);
			line-height: var(--hx-space-18);
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'] .page-header-actions {
			display: flex;
			flex: 0 0 auto;
			align-items: center;
			gap: var(--hx-space-8);
		}
		[data-harness-component='page-header'].page-header[data-variant='panel'] .page-header-title {
			line-height: calc(var(--hx-space-24) + var(--hx-border-thin));
		}
		[data-harness-component='page-header'].page-header[data-variant='title'] {
			padding: 0;
			border: 0;
			background: var(--hx-color-background);
		}
		[data-harness-component='page-header'].page-header[data-variant='title'] .page-header-title {
			white-space: nowrap;
			font-weight: var(--hx-style-weight-semibold);
			line-height: var(--hx-style-leading-none);
			letter-spacing: var(--hx-style-tracking-tight);
		}
		[data-harness-component='page-header'].page-header[data-variant='page'] {
			min-height: var(--hx-space-64);
			align-items: center;
			padding: 0 var(--hx-space-32);
			background: var(--hx-color-background);
		}
		[data-harness-component='page-header'].page-header[data-variant='takeover'] {
			padding: var(--hx-space-24) var(--hx-space-24) 0;
			border-bottom: 0;
			background: var(--hx-color-surface);
		}
		[data-harness-component='page-header'].page-header[data-variant='takeover'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: calc((var(--hx-style-weight-semibold) + var(--hx-style-weight-bold)) / 2);
			line-height: var(--hx-space-26);
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-approval'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-approval']
			.page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			white-space: nowrap;
		}
		[data-harness-component='page-header'].page-header[data-variant='heading'] {
			width: max-content;
			max-width: 100%;
			padding: 0;
			border: 0;
			background: transparent;
		}
		[data-harness-component='page-header'].page-header[data-variant='heading'] .page-header-title {
			font-size: var(--hx-space-28);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			white-space: nowrap;
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='takeover'] {
				padding: var(--hx-space-24) var(--hx-space-18) 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='title'] .page-header-title {
				font-size: var(--hx-type-size-xl);
				font-weight: var(--hx-style-weight-bold);
				line-height: var(--hx-space-22);
				letter-spacing: normal;
			}

			[data-harness-component='page-header'].page-header {
				border-bottom: 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='page'] {
				min-height: 0;
				padding: var(--hx-space-20) var(--hx-space-16) var(--hx-space-14);
				border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
			}
			[data-harness-component='page-header'].page-header[data-variant='panel'] {
				align-items: center;
				gap: var(--hx-space-8);
				padding: var(--hx-space-22) var(--hx-space-16) var(--hx-space-12);
			}
			[data-harness-component='page-header'].page-header[data-variant='panel']::before {
				content: '';
				position: absolute;
				inset: var(--hx-space-8) 0 auto;
				width: var(--hx-space-36);
				height: var(--hx-space-4);
				margin-inline: auto;
				border-radius: var(--hx-radius-pill);
				background: var(--hx-color-border-strong);
			}
			[data-harness-component='page-header'].page-header[data-variant='panel'] .page-header-title {
				font-size: var(--hx-type-size-xl);
				line-height: var(--hx-space-26);
			}
			[data-harness-component='page-header'] .page-header-subtitle {
				margin-top: var(--hx-space-2);
			}
			[data-harness-component='page-header'].page-header[data-variant='vault-approval'] {
				gap: var(--hx-space-16);
				padding: var(--hx-space-4) var(--hx-space-16) 0;
				border-bottom: 0;
				background: var(--hx-color-background);
			}
			[data-harness-component='page-header'].page-header[data-variant='vault-approval']
				.page-header-title {
				line-height: var(--hx-space-26);
			}
			[data-harness-component='page-header'].page-header[data-variant='heading'] {
				width: 100%;
				padding: var(--hx-space-20) var(--hx-space-16) var(--hx-space-16);
				border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
				background: var(--hx-color-background);
			}
			[data-harness-component='page-header'].page-header[data-variant='heading']
				.page-header-title {
				font-size: var(--hx-type-size-xl);
				line-height: var(--hx-space-26);
			}
		}
		[data-harness-component='page-header'] .review-close {
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-36);
			height: var(--hx-space-36);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			color: var(--hx-color-text);
			background: var(--hx-color-surface);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		[data-harness-component='page-header'] .review-close svg {
			display: block;
			width: var(--hx-space-16);
			height: var(--hx-space-16);
			color: var(--hx-color-text);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'] .review-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-pill);
			}
			[data-harness-component='page-header'] .review-close svg {
				width: var(--hx-space-18);
				height: var(--hx-space-18);
			}
		}
	}
</style>
