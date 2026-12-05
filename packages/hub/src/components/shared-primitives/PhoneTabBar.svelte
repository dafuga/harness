<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_adnylrvfra -->
<script module lang="ts">
	export const example = {
		items: [
			{ label: 'Home', active: true },
			{ label: 'Tasks', count: '3', tone: 'error' },
			{ label: 'Reminders', count: '2', tone: 'primary' },
			{ label: 'Agents' },
			{ label: 'More' }
		]
	};

	export const examples = {
		PrivateBrowsersPage: {
			variant: 'private-browsers',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks' },
				{ label: 'Reminders' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		},
		HubListsPage: {
			variant: 'hub-lists',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '4', tone: 'error' },
				{ label: 'Reminders', count: '3', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		}
	};
</script>

<script lang="ts">
	let {
		items,
		variant
	}: {
		items: { label: string; count?: string; tone?: 'error' | 'primary'; active?: boolean }[];
		variant?: 'default' | 'private-browsers' | 'hub-lists';
	} = $props();
	const designed = $derived(variant === 'private-browsers');
	const hubLists = $derived(variant === 'hub-lists');
	const barMod = $derived(
		designed ? 'phone-tab-bar-bar-pb' : hubLists ? 'phone-tab-bar-bar-hub' : ''
	);
	const hubIcons = [
		'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
		'M5 5h3v14H5z M10.5 5h3v9h-3z M16 5h3v11h-3z',
		'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0',
		'M12 4v3M6 7h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 12v2M15 12v2',
		'M5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z M17 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z'
	];
</script>

<!-- Tab icons are fixed design markup, chosen by tab position and by the page's variant. -->
{#snippet tabIcon(index: number)}
	<hx-svg
		class="phone-tab-bar-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#if hubLists}
			<hx-svg-path d={hubIcons[index]} />
		{:else if index >= 4}
			<hx-svg-circle cx="5" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
			<hx-svg-circle cx="12" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
			<hx-svg-circle cx="19" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
		{:else if designed && index === 0}
			<hx-svg-path d="M3 11l9-7 9 7v9H3z" />
		{:else if designed && index === 1}
			<hx-svg-rect x="4" y="4" width="16" height="16" rx="2" />
			<hx-svg-path d="M8 12l3 3 5-6" />
		{:else if designed && index === 2}
			<hx-svg-path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z" />
		{:else if designed}
			<hx-svg-rect x="4" y="8" width="16" height="12" rx="3" />
			<hx-svg-path d="M12 4v4" />
		{:else if index === 0}
			<hx-svg-path d="M3.5 11L12 4l8.5 7" />
			<hx-svg-path d="M6 9.8V20h4.5v-5.5h3V20H18V9.8" />
		{:else if index === 1}
			<hx-svg-rect x="3.5" y="4" width="4" height="16" rx="1" />
			<hx-svg-rect x="10" y="4" width="4" height="10" rx="1" />
			<hx-svg-rect x="16.5" y="4" width="4" height="13" rx="1" />
		{:else if index === 2}
			<hx-svg-path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
			<hx-svg-path d="M10 20.5a2 2 0 0 0 4 0" />
		{:else}
			<hx-svg-rect x="4.5" y="8" width="15" height="11" rx="2.5" />
			<hx-svg-path d="M12 8V4.5M2.5 12v3M21.5 12v3" />
			<hx-svg-circle cx="12" cy="3.5" r="1" fill="currentColor" stroke="none" />
			<hx-svg-circle cx="9" cy="13" r="1.3" fill="currentColor" stroke="none" />
			<hx-svg-circle cx="15" cy="13" r="1.3" fill="currentColor" stroke="none" />
		{/if}
	</hx-svg>
{/snippet}

<hx-nav
	class="phone-tab-bar-bar {barMod}"
	aria-label="Primary"
	data-harness-component="phone-tab-bar"
>
	{#each items as item, index (index)}
		<hx-div
			class={item.active ? 'phone-tab-bar-tab phone-tab-bar-tab-current' : 'phone-tab-bar-tab'}
			aria-current={item.active ? 'page' : undefined}
		>
			<hx-span class="phone-tab-bar-icon-wrap">
				<hx-span
					class={item.active
						? 'phone-tab-bar-ink phone-tab-bar-ink-current'
						: 'phone-tab-bar-ink phone-tab-bar-ink-muted'}>{@render tabIcon(index)}</hx-span
				>
				{#if item.count}
					<hx-span
						class={item.tone === 'error'
							? 'phone-tab-bar-count phone-tab-bar-count-error'
							: 'phone-tab-bar-count phone-tab-bar-count-primary'}>{item.count}</hx-span
					>
				{/if}
			</hx-span>
			<hx-span
				class={item.active
					? 'phone-tab-bar-label phone-tab-bar-ink phone-tab-bar-ink-current'
					: 'phone-tab-bar-label phone-tab-bar-ink phone-tab-bar-ink-muted'}>{item.label}</hx-span
			>
		</hx-div>
	{/each}
</hx-nav>

<style>
	.phone-tab-bar-bar {
		display: flex;
		justify-content: space-between;
		box-sizing: border-box;
		width: 100%;
		padding: 11px 6px 32px;
		border-top: 1px solid var(--hx-color-border);
		background: var(--hx-color-background);
	}

	.phone-tab-bar-tab {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		font-size: 11px;
		font-weight: 600;
		line-height: 14px;
		color: var(--hx-color-text-supporting);
	}

	.phone-tab-bar-tab-current {
		color: var(--hx-color-text);
	}

	.phone-tab-bar-ink-muted {
		display: flex;
		color: var(--hx-color-text-supporting);
		font-weight: 600;
	}

	.phone-tab-bar-ink-current {
		display: flex;
		color: var(--hx-color-text);
		font-weight: 700;
	}

	.phone-tab-bar-icon-wrap {
		position: relative;
		display: flex;
	}

	.phone-tab-bar-icon {
		flex: none;
		display: block;
		width: var(--phone-tab-bar-icon-size, 20px);
		height: var(--phone-tab-bar-icon-size, 20px);
	}

	.phone-tab-bar-label {
		font-size: 11px;
		line-height: 14px;
		white-space: nowrap;
	}

	.phone-tab-bar-count {
		position: absolute;
		top: -8px;
		right: -9px;
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}

	.phone-tab-bar-count-error {
		background: var(--hx-color-error);
		color: var(--hx-color-primary-contrast);
	}

	.phone-tab-bar-count-primary {
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
	}

	.phone-tab-bar-bar-pb {
		padding: 8px 0 10px;
		height: 63px;
		--phone-tab-bar-icon-size: 22px;
	}

	.phone-tab-bar-bar-pb .phone-tab-bar-ink-muted {
		color: var(--hx-color-text-muted);
	}

	.phone-tab-bar-bar-pb .phone-tab-bar-label {
		font-size: 10px;
	}

	.phone-tab-bar-bar-hub {
		padding: 6px 8px 26px;
		background: var(--hx-color-surface);
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-tab {
		position: relative;
		justify-content: center;
		gap: 2px;
		min-height: 48px;
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-icon-wrap {
		position: static;
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-ink-muted {
		color: var(--hx-color-text-muted);
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-label {
		font-size: 10px;
		font-weight: 600;
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-count {
		top: 0;
		right: auto;
		left: calc(50% + 4px);
		line-height: 14px;
	}

	.phone-tab-bar-bar-hub .phone-tab-bar-count-error {
		color: var(--hx-color-background);
	}
</style>
