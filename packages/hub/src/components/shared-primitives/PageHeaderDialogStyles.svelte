<!-- @harness-tier molecule -->
<!-- @harness-uid u_6wx76uuk3e -->
<script lang="ts"></script>

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='dialog'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-18) var(--hx-space-16) var(--hx-space-24);
			border-color: var(--hx-color-option-line);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='dialog'] .page-header-title {
			font-size: calc((var(--hx-type-size-lg) + var(--hx-type-size-xl)) / 2);
			font-weight: calc((var(--hx-style-weight-semibold) + var(--hx-style-weight-bold)) / 2);
			line-height: normal;
		}
		[data-harness-component='page-header'].page-header[data-variant='docked'] {
			align-items: center;
			padding: var(--hx-space-20) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='docked'] .page-header-title {
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			white-space: nowrap;
		}
		[data-harness-component='page-header'] .docked-close {
			box-sizing: border-box;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			color: var(--hx-color-text-dialog);
			background: transparent;
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			cursor: pointer;
		}
		[data-harness-component='page-header'].page-header[data-variant='notification-settings'] {
			align-items: center;
			justify-content: flex-start;
			gap: var(--hx-space-10);
			padding: var(--hx-space-22) var(--hx-space-28) var(--hx-space-18);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='notification-settings']
			.page-header-mark {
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
			color: var(--hx-color-ask-head);
		}
		[data-harness-component='page-header'].page-header[data-variant='notification-settings']
			.page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			white-space: nowrap;
		}
		[data-harness-component='page-header'].page-header[data-variant='plan-detail'] {
			align-items: flex-start;
			padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='plan-detail']
			.page-header-title {
			margin: 0 0 var(--hx-space-6);
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-space-26);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		[data-harness-component='page-header'].page-header[data-variant='plan-detail']
			.page-header-subtitle {
			margin: 0;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-regular);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'] .plan-detail-close {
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
			padding: var(--hx-space-1) var(--hx-space-6);
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			color: var(--hx-color-text-dialog);
			cursor: pointer;
		}
		[data-harness-component='page-header'] .plan-detail-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text-dialog);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='notification-settings'] {
				padding: var(--hx-space-10) var(--hx-space-20) var(--hx-space-14);
			}
			[data-harness-component='page-header'].page-header[data-variant='notification-settings']
				.page-header-mark {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
				border: 0;
				border-radius: 0;
				background: transparent;
			}
			[data-harness-component='page-header'].page-header[data-variant='notification-settings']
				.page-header-mark
				svg {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
			}
			[data-harness-component='page-header'].page-header[data-variant='notification-settings']
				.page-header-title {
				font-size: var(--hx-space-22);
			}
			[data-harness-component='page-header'].page-header[data-variant='page'] .page-header-title,
			[data-harness-component='page-header'].page-header[data-variant='dialog'] .page-header-title {
				font-size: var(--hx-space-26);
				line-height: var(--hx-space-32);
				letter-spacing: -0.01em;
			}
			[data-harness-component='page-header'].page-header[data-variant='dialog'] {
				gap: var(--hx-space-12);
				padding: var(--hx-space-8) var(--hx-space-8) 0 var(--hx-space-20);
				color: var(--hx-color-text);
			}
			[data-harness-component='page-header'].page-header[data-variant='dialog'] .page-header-title {
				font-size: var(--hx-space-22);
				line-height: var(--hx-space-28);
				font-weight: var(--hx-style-weight-bold);
				letter-spacing: normal;
			}
			[data-harness-component='page-header'].page-header[data-variant='docked'] {
				gap: var(--hx-space-12);
				padding: var(--hx-space-12) var(--hx-space-16);
				border-bottom: 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='docked'] .page-header-title {
				font-size: var(--hx-type-size-xl);
			}
			[data-harness-component='page-header'] .docked-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-large);
			}
			[data-harness-component='page-header'].page-header[data-variant='plan-detail'] {
				padding: var(--hx-space-10) var(--hx-space-16) var(--hx-space-16);
			}
			[data-harness-component='page-header'].page-header[data-variant='plan-detail']
				.page-header-title {
				white-space: normal;
			}
			[data-harness-component='page-header'].page-header[data-variant='plan-detail']
				.page-header-subtitle {
				font-size: var(--hx-space-14);
				line-height: var(--hx-space-20);
				white-space: normal;
			}
		}
	}
</style>
