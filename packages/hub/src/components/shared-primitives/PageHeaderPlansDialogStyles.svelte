<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vbrffl2ilh -->
<script lang="ts"></script>

<style>
	:global {
		.page-header[data-variant='plans-dialog'] {
			align-items: center;
			padding: 0 0 var(--hx-space-16);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		.page-header[data-variant='plans-dialog'] .page-header-copy {
			display: flex;
			align-items: baseline;
			gap: var(--hx-space-10);
		}
		.page-header[data-variant='plans-dialog'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-semibold);
			line-height: var(--hx-space-28);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
		}
		.page-header[data-variant='plans-dialog'] .page-header-subtitle {
			margin: 0;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-regular);
			line-height: var(--hx-space-18);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		.page-header[data-variant='plans-dialog'] .page-header-actions {
			gap: var(--hx-space-10);
		}
		.page-header[data-variant='plans-dialog'] .plans-dialog-new {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			height: calc(var(--hx-space-32) + var(--hx-space-2));
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0 var(--hx-space-14);
			border: var(--hx-border-thin) solid var(--hx-color-text);
			border-radius: var(--hx-radius-small);
			background: var(--hx-color-text);
			color: var(--panel);
			font-family: inherit;
			font-size: var(--hx-type-size-compact);
			font-weight: var(--hx-style-weight-semibold);
			line-height: normal;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			cursor: pointer;
		}
		.page-header[data-variant='plans-dialog'] .plans-dialog-close {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: calc(var(--hx-space-32) + var(--hx-space-2));
			height: calc(var(--hx-space-32) + var(--hx-space-2));
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			background: var(--hx-color-surface);
			cursor: pointer;
		}
		.page-header[data-variant='plans-dialog'] .plans-dialog-close svg {
			display: block;
			width: var(--hx-space-14);
			height: var(--hx-space-14);
			color: var(--hx-color-text-muted);
		}
		@media (max-width: 600px) {
			.page-header[data-variant='plans-dialog'] {
				display: grid;
				grid-template-columns: minmax(0, 1fr) auto;
				grid-template-areas:
					'title close'
					'subtitle new';
				align-items: center;
				gap: var(--hx-space-4) var(--hx-space-12);
				padding: var(--hx-space-4) var(--hx-space-16) var(--hx-space-12);
				border-bottom: 0;
			}
			.page-header[data-variant='plans-dialog'] .page-header-copy,
			.page-header[data-variant='plans-dialog'] .page-header-actions {
				display: contents;
			}
			.page-header[data-variant='plans-dialog'] .page-header-title {
				grid-area: title;
			}
			.page-header[data-variant='plans-dialog'] .page-header-subtitle {
				grid-area: subtitle;
			}
			.page-header[data-variant='plans-dialog'] .plans-dialog-new {
				grid-area: new;
				justify-self: start;
				height: var(--hx-space-44);
			}
			.page-header[data-variant='plans-dialog'] .plans-dialog-close {
				grid-area: close;
				width: var(--hx-space-44);
				height: var(--hx-space-44);
			}
		}
	}
</style>
