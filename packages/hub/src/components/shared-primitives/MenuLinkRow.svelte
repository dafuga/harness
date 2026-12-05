<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_b5hurb3gx3 -->
<script module lang="ts">
	export const example = {
		label: 'Projects',
		href: '#projects',
		icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
	};
</script>

<script lang="ts">
	let { label, href, icon }: { label: string; href: string; icon: string } = $props();
</script>

<hx-a class="menu-link-row" data-harness-component="menu-link-row" {href}>
	<hx-span class="menu-link-row-tile" aria-hidden="true">
		<hx-svg class="menu-link-row-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<hx-svg-path d={icon} />
		</hx-svg>
	</hx-span>
	<hx-span class="menu-link-row-label">{label}</hx-span>
	<hx-svg class="menu-link-row-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<hx-svg-path d="M9 6l6 6-6 6" />
	</hx-svg>
</hx-a>

<style>
	.menu-link-row {
		display: flex;
		align-items: center;
		gap: 12px;
		box-sizing: border-box;
		width: 100%;
		height: 60px;
		margin: 0;
		padding: 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		text-decoration: none;
	}

	.menu-link-row-tile {
		display: inline-flex;
		flex: 0 0 34px;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 34px;
		height: 34px;
		margin: 0;
		padding: 0;
		border-radius: 8px;
		background: var(--hx-color-background);
	}

	.menu-link-row-icon {
		display: block;
		box-sizing: border-box;
		width: 18px;
		height: 18px;
		margin: 0;
		padding: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		color: var(--hx-color-primary-ink);
	}

	.menu-link-row-label {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		padding: 0;
		font-size: 15px;
		font-weight: 400;
		line-height: 1.3;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.menu-link-row-chevron {
		display: block;
		flex: 0 0 16px;
		box-sizing: border-box;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		color: var(--hx-color-text-muted);
	}
</style>
