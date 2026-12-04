<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_qkwka4ymjc -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='vault-add-login'] {
			align-items: center;
			padding: var(--hx-space-20) var(--hx-space-28);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='vault-add-login'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.vault-add-login-close {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-36);
			height: var(--hx-space-36);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: var(--hx-border-thin) var(--hx-space-6);
			color: var(--hx-color-text-dialog);
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-large);
			cursor: pointer;
		}
		.vault-add-login-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-16);
			height: var(--hx-space-16);
			color: var(--hx-color-text-dialog);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='vault-add-login'] {
				padding: var(--hx-space-12) var(--hx-space-16);
			}
			.page-header[data-variant='vault-add-login'] .page-header-title {
				font-size: var(--hx-type-size-lg);
			}
			.vault-add-login-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				padding: 0;
				border: 0;
				background: transparent;
				border-radius: var(--hx-radius-large);
			}
		}
		.page-header[data-variant='vault-import'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='vault-import'] .page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='vault-import'] .vault-import-close {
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
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			color: var(--hx-color-text-dialog);
			cursor: pointer;
		}
		.page-header[data-variant='vault-import'] .vault-import-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text-dialog);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='vault-import'] {
				flex-direction: row-reverse;
				justify-content: flex-start;
				gap: var(--hx-space-8);
				padding: var(--hx-space-8) var(--hx-space-16);
				border-bottom: 0;
			}
			.page-header[data-variant='vault-import'] .vault-import-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border: 0;
				background: transparent;
				border-radius: var(--hx-radius-large);
			}
			.page-header[data-variant='vault-import'] .vault-import-close svg {
				width: var(--hx-space-20);
				height: var(--hx-space-20);
			}
		}
	}
</style>
