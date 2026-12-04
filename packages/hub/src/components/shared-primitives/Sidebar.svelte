<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		brand: 'Harness Hub',
		items: [
			{ label: 'Home', active: true },
			{ label: 'Tasks', count: '3', tone: 'error' },
			{ label: 'Reminders', count: '2', tone: 'primary' },
			{ label: 'Agents' },
			{ label: 'Projects' },
			{ label: 'Scheduled' },
			{ label: 'Plans' }
		],
		settings: 'Settings'
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		brand,
		items,
		settings,
		children
	}: {
		brand: string;
		items: { label: string; count?: string; tone?: string; active?: boolean }[];
		settings: string;
		children?: Snippet;
	} = $props();
</script>

<!-- Row icons are fixed design markup, chosen by row position. -->
{#snippet navIcon(index: number)}
	{#if index === 0}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z"
			/></hx-svg
		>
	{:else if index === 1}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3" width="3" height="10" rx=".6" /><hx-svg-rect
				x="6.5"
				y="3"
				width="3"
				height="6.5"
				rx=".6"
			/><hx-svg-rect x="10.5" y="3" width="3" height="8" rx=".6" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z" /><hx-svg-path
				d="M6.5 14h3"
			/></hx-svg
		>
	{:else if index === 3}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="3" y="5" width="10" height="8" rx="2" /><hx-svg-path
				d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01"
			/></hx-svg
		>
	{:else if index === 4}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
			/></hx-svg
		>
	{:else if index === 5}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
				d="M2.5 7h11M5.5 2v3M10.5 2v3"
			/></hx-svg
		>
	{:else}
		<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 2.5h5.2L12.5 5.8v7.7H4z" /><hx-svg-path
				d="M6.5 8.5h3.5M6.5 11h3.5"
			/></hx-svg
		>
	{/if}
{/snippet}

<hx-div class="sidebar-shell" data-harness-component="sidebar">
	<hx-nav class="sidebar" aria-label="Hub sections">
		<hx-div class="brand">
			<hx-svg class="brand-mark" viewBox="0 0 14 14" aria-hidden="true"
				><hx-svg-rect width="14" height="14" rx="4" /></hx-svg
			>
			<hx-span class="brand-name">{brand}</hx-span>
		</hx-div>
		<hx-ul class="nav-list">
			{#each items as item, index (index)}
				<hx-li
					class={item.active ? 'nav-row active' : 'nav-row'}
					aria-current={item.active ? 'page' : undefined}
				>
					{@render navIcon(index)}
					<hx-span class="nav-label">{item.label}</hx-span>
					{#if item.count}
						<hx-span class={item.tone === 'error' ? 'count error' : 'count'}>{item.count}</hx-span>
					{/if}
				</hx-li>
			{/each}
		</hx-ul>
		<hx-ul class="nav-list foot">
			<hx-li class="nav-row">
				<hx-svg class="nav-icon" viewBox="0 0 16 16" aria-hidden="true"
					><hx-svg-path d="M2.5 5h11M2.5 11h11" /><hx-svg-circle
						cx="6"
						cy="5"
						r="1.6"
					/><hx-svg-circle cx="10.5" cy="11" r="1.6" /></hx-svg
				>
				<hx-span class="nav-label">{settings}</hx-span>
			</hx-li>
		</hx-ul>
	</hx-nav>
	<hx-div class="page-content">{@render children?.()}</hx-div>
</hx-div>

<style>
	.sidebar-shell {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: 220px;
		height: 898px;
		padding: 18px 12px 20px 12px;
		background: var(--hx-color-surface);
		border-right: 1px solid var(--hx-color-border);
		border-radius: 0;
	}
	.sidebar {
		box-sizing: border-box;
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-height: 0;
		margin: 0;
		padding: 0;
	}
	.brand {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 12px;
		height: 26px;
		margin: 0 0 18px;
		padding: 0 12px 0 13px;
	}
	.brand-mark {
		flex: 0 0 14px;
		width: 14px;
		height: 14px;
		fill: var(--hx-gold);
	}
	.brand-name {
		min-width: 0;
		color: var(--hx-color-text);
		font-size: 15px;
		font-weight: 600;
		white-space: nowrap;
	}
	.nav-list {
		display: flex;
		flex-direction: column;
		gap: 11px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.foot {
		margin-top: auto;
	}
	.nav-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		height: 37px;
		margin: 0;
		padding: 0 12px 0 13px;
		border-radius: 8px;
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 400;
		white-space: nowrap;
	}
	.nav-row.active {
		background: var(--hx-color-selected);
	}
	.nav-icon {
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
		color: var(--hx-color-text);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
	}
	.nav-label {
		flex: 1 1 auto;
		min-width: 0;
		color: var(--hx-color-text);
	}
	.count {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 20px;
		height: 20px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-size: 11px;
		font-weight: 700;
		line-height: 1;
	}
	.count.error {
		background: var(--hx-color-error);
		color: var(--hx-color-personal-primary-text);
	}
	.page-content {
		position: absolute;
		top: 0;
		left: 220px;
		box-sizing: border-box;
		width: 1220px;
		height: 898px;
		min-width: 0;
	}

	@media (max-width: 600px) {
		.sidebar-shell {
			width: 100%;
			height: auto;
			padding: 12px;
			border-right: 0;
			border-bottom: 1px solid var(--hx-color-border);
		}
		.sidebar {
			flex: none;
		}
		.brand {
			margin-bottom: 8px;
		}
		.nav-list {
			flex-direction: row;
			flex-wrap: wrap;
			gap: 8px;
		}
		.nav-row {
			width: auto;
		}
		.foot {
			margin-top: 0;
		}
		/* Stacked inside the shell, the content is the page again, not the sidebar's surface. */
		.page-content {
			position: static;
			width: 100%;
			height: auto;
			background: var(--hx-color-background);
		}
	}
</style>
