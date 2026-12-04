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
</script>

<script lang="ts">
	let {
		items
	}: {
		items: { label: string; count?: string; tone?: 'error' | 'primary'; active?: boolean }[];
	} = $props();
</script>

<!-- Tab icons are fixed design markup, chosen by tab position. -->
{#snippet tabIcon(index: number)}
	{#if index === 0}
		<hx-svg
			class="phone-tab-bar-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			><hx-svg-path d="M3.5 11L12 4l8.5 7" /><hx-svg-path
				d="M6 9.8V20h4.5v-5.5h3V20H18V9.8"
			/></hx-svg
		>
	{:else if index === 1}
		<hx-svg
			class="phone-tab-bar-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			><hx-svg-rect x="3.5" y="4" width="4" height="16" rx="1" /><hx-svg-rect
				x="10"
				y="4"
				width="4"
				height="10"
				rx="1"
			/><hx-svg-rect x="16.5" y="4" width="4" height="13" rx="1" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg
			class="phone-tab-bar-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			><hx-svg-path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><hx-svg-path
				d="M10 20.5a2 2 0 0 0 4 0"
			/></hx-svg
		>
	{:else if index === 3}
		<hx-svg
			class="phone-tab-bar-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			><hx-svg-rect x="4.5" y="8" width="15" height="11" rx="2.5" /><hx-svg-path
				d="M12 8V4.5M2.5 12v3M21.5 12v3"
			/><hx-svg-circle cx="12" cy="3.5" r="1" fill="currentColor" stroke="none" /><hx-svg-circle
				cx="9"
				cy="13"
				r="1.3"
				fill="currentColor"
				stroke="none"
			/><hx-svg-circle cx="15" cy="13" r="1.3" fill="currentColor" stroke="none" /></hx-svg
		>
	{:else}
		<hx-svg class="phone-tab-bar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-circle cx="5" cy="12" r="1.8" fill="currentColor" /><hx-svg-circle
				cx="12"
				cy="12"
				r="1.8"
				fill="currentColor"
			/><hx-svg-circle cx="19" cy="12" r="1.8" fill="currentColor" /></hx-svg
		>
	{/if}
{/snippet}

<hx-nav class="phone-tab-bar-bar" aria-label="Primary" data-harness-component="phone-tab-bar">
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
		width: 20px;
		height: 20px;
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
</style>
