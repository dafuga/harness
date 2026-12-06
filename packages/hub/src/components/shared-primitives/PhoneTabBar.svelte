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
		HubRemindersPage: {
			variant: 'counted-tabs',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary', active: true },
				{ label: 'Agents' },
				{ label: 'More' }
			]
		},
		VaultSettingsPage: {
			variant: 'dark-counts',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary' },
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
		variant?: 'default' | 'private-browsers' | 'counted-tabs' | 'dark-counts';
	} = $props();
	const designed = $derived(variant === 'private-browsers');
	const counted = $derived(variant === 'counted-tabs');
	// Count text takes the dark page text colour on its fill, as the Vault settings design draws it.
	const darkCounts = $derived(variant === 'dark-counts');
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
		{#if index >= 4}
			<hx-svg-circle cx="5" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
			<hx-svg-circle cx="12" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
			<hx-svg-circle cx="19" cy="12" r={designed ? 2 : 1.8} fill="currentColor" stroke="none" />
		{:else if counted && index === 0}
			<hx-svg-path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
		{:else if counted && index === 1}
			<hx-svg-rect x="3" y="4" width="5" height="16" rx="1" />
			<hx-svg-rect x="10" y="4" width="5" height="10" rx="1" />
			<hx-svg-rect x="17" y="4" width="4" height="13" rx="1" />
		{:else if counted && index === 2}
			<hx-svg-path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
			<hx-svg-path d="M10 20a2 2 0 0 0 4 0" />
		{:else if counted}
			<hx-svg-rect x="5" y="8" width="14" height="11" rx="2" />
			<hx-svg-path d="M12 4v4M9 13h.01M15 13h.01M9 17h6" />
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

{#snippet tabBody(item: (typeof items)[number], index: number)}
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
{/snippet}

<hx-nav
	class={`phone-tab-bar-bar${designed ? ' phone-tab-bar-bar-pb' : ''}${counted ? ' phone-tab-bar-bar-counted' : ''}${darkCounts ? ' phone-tab-bar-bar-dark-counts' : ''}`}
	aria-label="Primary"
	data-harness-component="phone-tab-bar"
>
	{#each items as item, index (index)}
		{#if counted}
			<hx-button
				type="button"
				class={item.active ? 'phone-tab-bar-tab phone-tab-bar-tab-current' : 'phone-tab-bar-tab'}
				aria-label={item.count ? `${item.count} ${item.label}` : item.label}
				aria-current={item.active ? 'page' : undefined}
			>
				{@render tabBody(item, index)}
			</hx-button>
		{:else}
			<hx-div
				class={item.active ? 'phone-tab-bar-tab phone-tab-bar-tab-current' : 'phone-tab-bar-tab'}
				aria-current={item.active ? 'page' : undefined}
			>
				{@render tabBody(item, index)}
			</hx-div>
		{/if}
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
	.phone-tab-bar-bar-counted {
		height: 81px;
		padding: 6px 8px 0;
		--phone-tab-bar-icon-size: 22px;
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-tab {
		min-height: 44px;
		gap: 2px;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font-family: inherit;
		color: var(--hx-color-text-muted);
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-ink-muted {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-label {
		line-height: 1.2;
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-count {
		top: -6px;
		right: -10px;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		font-size: 11px;
		line-height: 18px;
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-count-error {
		background: var(--hx-color-error-fill);
		color: var(--hx-color-primary-contrast);
	}
	.phone-tab-bar-bar-counted .phone-tab-bar-count-primary {
		background: var(--hx-color-warning-fill);
		color: var(--hx-color-text);
	}
	.phone-tab-bar-bar-dark-counts {
		height: 81px;
	}
	.phone-tab-bar-bar-dark-counts .phone-tab-bar-count {
		color: var(--hx-color-text);
	}
	.phone-tab-bar-bar-dark-counts .phone-tab-bar-ink-muted > .phone-tab-bar-icon {
		color: var(--hx-color-text-supporting);
	}
	.phone-tab-bar-bar-dark-counts .phone-tab-bar-ink-current > .phone-tab-bar-icon {
		color: var(--hx-color-text);
	}
</style>
