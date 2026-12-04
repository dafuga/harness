<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- Global so the rules reach the icon components; every rule is qualified by the sidebar root attribute. -->
<script lang="ts">
	// Style-only component: this empty TS script gives the file a typed module so Hub (allowJs: false) can import it.
</script>

<style>
	:global {
		[data-harness-component='sidebar'].sidebar {
			position: relative;
			box-sizing: border-box;
			display: flex;
			flex: 0 0 220px;
			flex-direction: column;
			width: 220px;
			height: 898px;
			padding: 18px 12px 20px 12px;
			background: var(--hx-color-surface);
			border-right: 1px solid var(--hx-color-border);
		}
		[data-harness-component='sidebar'] .sidebar-brand {
			display: flex;
			align-items: center;
			gap: 14px;
			height: 24px;
			padding: 0 12px;
			font-size: 15px;
			font-weight: 600;
			color: var(--hx-color-text);
			white-space: nowrap;
		}
		[data-harness-component='sidebar'] .sidebar-nav {
			display: flex;
			flex-direction: column;
			gap: 11px;
			margin-top: 20px;
		}
		[data-harness-component='sidebar'] .sidebar-foot {
			display: flex;
			flex-direction: column;
			margin-top: auto;
		}
		[data-harness-component='sidebar'] .sidebar-item {
			display: flex;
			align-items: center;
			gap: 14px;
			height: 37px;
			padding: 0 12px 0 13px;
			border-radius: 8px;
			font-size: 14px;
			font-weight: 500;
			color: var(--hx-color-text);
			text-decoration: none;
			white-space: nowrap;
		}
		[data-harness-component='sidebar'] .sidebar-item-current {
			background: var(--hx-color-selected);
		}
		[data-harness-component='sidebar'] .sidebar-count {
			box-sizing: border-box;
			display: flex;
			align-items: center;
			justify-content: center;
			min-width: 20px;
			height: 20px;
			margin-left: auto;
			padding: 0 6px;
			border-radius: 999px;
			font-size: 11px;
			font-weight: 600;
			line-height: 1;
			font-variant-numeric: tabular-nums;
		}
		[data-harness-component='sidebar'] .sidebar-count-error {
			background: var(--hx-color-error-fill);
			color: var(--hx-color-on-error);
		}
		[data-harness-component='sidebar'] .sidebar-count-primary {
			background: var(--hx-color-primary-fill);
			color: var(--hx-color-text);
		}
		[data-harness-component='sidebar'] .sidebar-icon {
			flex: none;
			width: 16px;
			height: 16px;
			fill: none;
			stroke: currentColor;
			stroke-width: 1.5;
			stroke-linecap: round;
			stroke-linejoin: round;
		}
		[data-harness-component='sidebar'] .sidebar-knob {
			fill: var(--hx-color-surface);
			stroke: none;
		}
		[data-harness-component='sidebar'] .sidebar-logo {
			flex: none;
			width: 14px;
			height: 14px;
			fill: var(--hx-color-primary-fill);
		}
		[data-harness-component='sidebar'] .sidebar-slot {
			position: absolute;
			top: 0;
			left: 220px;
			box-sizing: border-box;
			width: 1220px;
			height: 898px;
			overflow: auto;
		}
	}
</style>
