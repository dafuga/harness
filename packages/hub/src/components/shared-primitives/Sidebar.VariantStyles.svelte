<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- Loaded after Sidebar.BaseStyles.svelte so the variant rules keep their original order. -->
<script lang="ts">
	// Style-only component: this empty TS script gives the file a typed module so Hub (allowJs: false) can import it.
</script>

<style>
	:global {
		/* The VaultRequestsPage variant: 232x640 with the design's spacing, colours and 13px labels. */
		[data-harness-component='sidebar'].sidebar-vault {
			flex: 0 0 232px;
			width: 232px;
			height: 640px;
			padding: 18px 12px;
			border-right: 1px solid var(--hx-color-surface-card-line);
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-brand {
			gap: 0;
			height: 32px;
			margin-bottom: 12px;
			padding: 0 10px;
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-logo {
			width: 10px;
			height: 10px;
			fill: var(--hx-color-primary-fill);
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-nav {
			gap: 2px;
			margin-top: 0;
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-item {
			gap: 10px;
			height: 34px;
			padding: 0 10px;
			font-size: 13px;
			color: var(--hx-color-chip-grey-text);
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-icon {
			color: var(--hx-color-chip-grey-text);
		}
		[data-harness-component='sidebar'].sidebar-vault .sidebar-slot {
			left: 232px;
			width: 1208px;
			height: 640px;
		}

		/* The VaultRequestReviewDialog variant: 240x1240 with 36px rows, 13px grey labels and a 15px bold brand. */
		[data-harness-component='sidebar'].sidebar-review {
			flex: 0 0 240px;
			width: 240px;
			height: 1240px;
			padding: 20px 12px;
			background: var(--hx-color-surface);
			border-right: 1px solid var(--hx-color-surface-card-line);
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-brand {
			gap: 10px;
			height: auto;
			padding: 0 8px 20px;
			font-size: 15px;
			font-weight: 700;
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-logo {
			width: 12px;
			height: 12px;
			fill: var(--hx-color-primary-fill);
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-nav {
			gap: 6px;
			margin-top: 6px;
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-item {
			gap: 12px;
			height: 36px;
			padding: 0 12px;
			font-size: 13px;
			font-weight: 400;
			color: var(--hx-color-chip-grey-text);
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-icon {
			color: var(--hx-color-chip-grey-text);
		}
		[data-harness-component='sidebar'].sidebar-review .sidebar-slot {
			left: 240px;
			width: 1200px;
			height: 1240px;
		}

		/* The HubMembersPage variant: 232x640 with 24px/16px padding, 36px rows, 14px labels and a 15px bold brand. */
		[data-harness-component='sidebar'].sidebar-members {
			flex: 0 0 232px;
			width: 232px;
			height: 640px;
			padding: 24px 16px;
			border-right: 1px solid var(--hx-color-border);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-brand {
			gap: 10px;
			height: auto;
			margin-bottom: 28px;
			padding: 0 10px;
			font-size: 15px;
			font-weight: 700;
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-logo {
			width: 18px;
			height: 18px;
			fill: var(--hx-color-primary-fill);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-nav {
			gap: 4px;
			margin-top: 0;
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-item {
			gap: 12px;
			height: 36px;
			padding: 0 10px;
			font-size: 14px;
			font-weight: 400;
			color: var(--hx-color-text-supporting);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-item-current {
			font-weight: 600;
			color: var(--hx-color-text);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-icon {
			color: var(--hx-color-text-supporting);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-item-current .sidebar-icon {
			color: var(--hx-color-text);
		}
		[data-harness-component='sidebar'].sidebar-members .sidebar-slot {
			left: 232px;
			width: 1208px;
			height: 640px;
		}

		/* The PrivateBrowsersPage variant: 220x760 with a card-line border, 1.4 line height labels and a primary-contrast error count. */
		[data-harness-component='sidebar'].sidebar-private {
			--sidebar-rail-height: 760px;
			height: var(--sidebar-rail-height);
			border-right: 1px solid var(--hx-color-surface-card-line);
		}
		[data-harness-component='sidebar'].sidebar-private .sidebar-item {
			line-height: 1.4;
		}
		[data-harness-component='sidebar'].sidebar-private .sidebar-icon {
			color: var(--hx-color-text);
		}
		[data-harness-component='sidebar'].sidebar-private .sidebar-count-error {
			color: var(--hx-color-primary-contrast);
		}
		[data-harness-component='sidebar'].sidebar-private .sidebar-slot {
			left: 220px;
			width: 1220px;
			height: var(--sidebar-rail-height);
		}
		/* The PrivateBrowserViewerPage variant: the private rail at 220x800 with its page-content slot at the same height. */
		[data-harness-component='sidebar'].sidebar-viewer {
			--sidebar-rail-height: 800px;
		}
		/* The HubBrowserViewerDialog variant: the private rail at 220x898 with Home as the only selected row, on a raised chip. */
		[data-harness-component='sidebar'].sidebar-hub-browser-viewer-dialog {
			--sidebar-rail-height: 898px;
		}
		[data-harness-component='sidebar'].sidebar-hub-browser-viewer-dialog .sidebar-item-current {
			background: var(--hx-color-surface-raised);
		}
		@media (max-width: 600px) {
			[data-harness-component='sidebar'].sidebar-private {
				display: block;
				width: 100%;
				height: auto;
				padding: 0;
				background: none;
				border-right: 0;
			}
			[data-harness-component='sidebar'].sidebar-private .sidebar-brand,
			[data-harness-component='sidebar'].sidebar-private .sidebar-nav,
			[data-harness-component='sidebar'].sidebar-private .sidebar-foot {
				display: none;
			}
			[data-harness-component='sidebar'].sidebar-private .sidebar-slot {
				position: static;
				width: 100%;
				height: auto;
			}
		}
		@media (max-width: 600px) {
			[data-harness-component='sidebar'].sidebar,
			[data-harness-component='sidebar'].sidebar-vault,
			[data-harness-component='sidebar'].sidebar-review,
			[data-harness-component='sidebar'].sidebar-members {
				display: block;
				width: 100%;
				height: auto;
				padding: 0;
				background: none;
				border-right: 0;
			}
			[data-harness-component='sidebar'] .sidebar-brand,
			[data-harness-component='sidebar'] .sidebar-nav,
			[data-harness-component='sidebar'] .sidebar-foot {
				display: none;
			}
			[data-harness-component='sidebar'] .sidebar-slot,
			[data-harness-component='sidebar'].sidebar-vault .sidebar-slot,
			[data-harness-component='sidebar'].sidebar-review .sidebar-slot,
			[data-harness-component='sidebar'].sidebar-members .sidebar-slot {
				position: static;
				width: 100%;
				height: auto;
			}
		}
	}
</style>
