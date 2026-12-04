<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_adnylrvfra -->
<script module lang="ts">
	import { defaultPhoneTabBarExample, phoneTabBarExamples } from './phoneTabBarPages';

	export const example = defaultPhoneTabBarExample;

	export const examples = phoneTabBarExamples;
</script>

<script lang="ts">
	import PhoneTabBarIcons from './PhoneTabBarIcons.svelte';
	import PhoneTabBarPageStyles from './PhoneTabBarPageStyles.svelte';
	import type { PhoneTabBarItem, PhoneTabBarVariant } from './PhoneTabBar.types';
	import { phoneTabBarPageClasses } from './phoneTabBarPages';
	let {
		items,
		variant
	}: {
		items: PhoneTabBarItem[];
		variant?: PhoneTabBarVariant;
	} = $props();
	const designed = $derived(variant === 'private-browsers');
	const hubAgents = $derived(variant === 'hub-agents');
	const barClass = $derived(
		`phone-tab-bar-bar ${phoneTabBarPageClasses[variant ?? 'default'] ?? ''}`.trim()
	);
</script>

<PhoneTabBarPageStyles />

<hx-nav
	class={designed ? 'phone-tab-bar-bar phone-tab-bar-bar-pb' : barClass}
	class:phone-tab-bar-bar-ha={hubAgents}
	aria-label="Primary"
	data-harness-component="phone-tab-bar"
>
	{#snippet tabContent(item: PhoneTabBarItem, index: number)}
		<hx-span class="phone-tab-bar-icon-wrap">
			<hx-span
				class={item.active
					? 'phone-tab-bar-ink phone-tab-bar-ink-current'
					: 'phone-tab-bar-ink phone-tab-bar-ink-muted'}
				><PhoneTabBarIcons {index} {designed} {hubAgents} {variant} /></hx-span
			>
			{#if item.count}
				<hx-span class={`phone-tab-bar-count phone-tab-bar-count-${item.tone ?? 'primary'}`}
					>{item.count}</hx-span
				>
			{/if}
		</hx-span>
		<hx-span
			class={item.active
				? 'phone-tab-bar-label phone-tab-bar-ink phone-tab-bar-ink-current'
				: 'phone-tab-bar-label phone-tab-bar-ink phone-tab-bar-ink-muted'}>{item.label}</hx-span
		>
	{/snippet}
	{#each items as item, index (index)}
		<hx-div
			class={item.active ? 'phone-tab-bar-tab phone-tab-bar-tab-current' : 'phone-tab-bar-tab'}
			aria-current={item.active ? 'page' : undefined}
		>
			{#if item.href}
				<hx-a
					class="phone-tab-bar-link"
					href={item.href}
					aria-current={item.active ? 'page' : undefined}
				>
					{@render tabContent(item, index)}
				</hx-a>
			{:else}
				{@render tabContent(item, index)}
			{/if}
		</hx-div>
	{/each}
</hx-nav>

<style>
	.phone-tab-bar-bar {
		display: flex;
		justify-content: space-between;
		box-sizing: border-box;
		width: 100%;
		padding: var(--phone-tab-bar-pad, 11px 6px 32px);
		height: var(--phone-tab-bar-h, auto);
		border-top: 1px solid var(--phone-tab-bar-line, var(--hx-color-border));
		background: var(--phone-tab-bar-bg, var(--hx-color-background));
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

	.phone-tab-bar-count-warning {
		background: var(--hx-color-warning-fill);
		color: var(--hx-color-text);
	}

	.phone-tab-bar-bar-ha {
		padding: 0;
		border-top: 0;
		height: 81px;
		box-shadow: inset 0 1px 0 var(--hx-color-border);
		--phone-tab-bar-icon-size: 22px;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-tab {
		gap: 0;
		padding-top: 12px;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-tab:first-child {
		margin-left: 7px;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-tab:last-child {
		margin-right: 7px;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-ink-muted {
		color: var(--hx-color-chip-grey-text);
		font-weight: 700;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-count {
		top: -6px;
		left: 16px;
		right: auto;
		font-size: 11px;
		line-height: 16px;
	}

	.phone-tab-bar-bar-ha .phone-tab-bar-count-error {
		background: var(--hx-color-error-fill);
	}
</style>
