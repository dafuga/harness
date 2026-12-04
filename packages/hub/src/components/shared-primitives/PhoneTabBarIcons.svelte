<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- Private to PhoneTabBar. Tab icons are fixed design markup, chosen by tab position and by the page's variant. -->
<script lang="ts">
	let { index, designed, hubAgents }: { index: number; designed: boolean; hubAgents: boolean } =
		$props();
	const dotRadius = $derived(designed || hubAgents ? 2 : 1.8);
</script>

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
		<hx-svg-circle cx="5" cy="12" r={dotRadius} fill="currentColor" stroke="none" />
		<hx-svg-circle cx="12" cy="12" r={dotRadius} fill="currentColor" stroke="none" />
		<hx-svg-circle cx="19" cy="12" r={dotRadius} fill="currentColor" stroke="none" />
	{:else if hubAgents && index === 0}
		<hx-svg-path d="M3 10.5L12 3l9 7.5" />
		<hx-svg-path d="M5 9.5V21h5v-6h4v6h5V9.5" />
	{:else if hubAgents && index === 1}
		<hx-svg-rect x="3" y="3" width="5" height="18" rx="1" />
		<hx-svg-rect x="10" y="3" width="5" height="12" rx="1" />
		<hx-svg-rect x="17" y="3" width="4" height="15" rx="1" />
	{:else if hubAgents && index === 2}
		<hx-svg-path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
		<hx-svg-path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
	{:else if hubAgents}
		<hx-svg-rect x="4" y="8" width="16" height="12" rx="3" />
		<hx-svg-path d="M12 4v4" />
		<hx-svg-path d="M9 13h.01M15 13h.01" />
		<hx-svg-path d="M2 14h2M20 14h2" />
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

<style>
	.phone-tab-bar-icon {
		flex: none;
		display: block;
		width: var(--phone-tab-bar-icon-size, 20px);
		height: var(--phone-tab-bar-icon-size, 20px);
	}

	:global(.phone-tab-bar-bar-ha) .phone-tab-bar-icon {
		color: var(--hx-color-chip-grey-text);
		font-weight: 700;
	}

	:global(.phone-tab-bar-bar-ha .phone-tab-bar-tab-current) .phone-tab-bar-icon {
		color: var(--hx-color-text);
		font-weight: 700;
	}
</style>
