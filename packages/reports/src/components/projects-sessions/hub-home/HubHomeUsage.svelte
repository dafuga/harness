<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_a64qvcpiu6 -->
<script lang="ts">
	import { homeQuotaUsage } from '$reports/lib/projects-sessions/hub-home/homeQuotaUsage';
	import HubHomeUsageList from './HubHomeUsageList.svelte';
	import { quotaPills } from './hubQuotaPills';
	import { hubUsageCoverage, hubUsageRows } from './hubUsageRows';
	import type { HomeView } from './hubHomeView.types';

	let { view }: { view: HomeView } = $props();
	const windows = [
		{ id: 'hour', label: 'Last hour' },
		{ id: 'day', label: 'Last 24 hours' }
	] as const;
	let selected = $state<(typeof windows)[number]['id']>('hour');
	const usage = $derived(homeQuotaUsage(view.quotaUsage ?? [], view.now));
	const titles = $derived(
		new Map(
			(view.computers?.snapshot?.liveOverview?.projects ?? []).flatMap((project) =>
				project.rows.map((row) => [row.itemId, row.title] as const)
			)
		)
	);
	const rows = $derived(hubUsageRows(usage[selected], titles));
	const limits = $derived(quotaPills(view.quota ?? [], view.now));
</script>

<hx-section class="hh-usage" aria-labelledby="hh-usage-title">
	<hx-div class="hh-section-head hh-usage-head">
		<hx-h2 class="hh-section-title" id="hh-usage-title">Model usage</hx-h2>
		<hx-div class="hh-usage-windows" role="group" aria-label="Time window">
			{#each windows as window (window.id)}
				<hx-button
					type="button"
					class="hh-usage-window"
					aria-pressed={selected === window.id}
					onclick={() => (selected = window.id)}>{window.label}</hx-button
				>
			{/each}
		</hx-div>
	</hx-div>
	<hx-div class="hh-usage-panel">
		{#if limits.length}
			<hx-p class="hh-usage-limits">Now: {limits.map((limit) => limit.text).join(' · ')}</hx-p>
		{/if}
		{#if rows.models.length}
			<hx-div class="hh-usage-columns">
				<HubHomeUsageList title="By model" rows={rows.models} />
				<HubHomeUsageList title="Top tasks and sessions" rows={rows.consumers} />
			</hx-div>
		{:else}
			<hx-p class="hh-usage-empty"
				>{usage.coverage.some((entry) => entry.state === 'recent')
					? 'No model use counted in this window.'
					: 'No computer has a current usage reading.'}</hx-p
			>
		{/if}
		<hx-div class="hh-usage-notes">
			<hx-p
				>Share is an estimate: tokens weighted by API list price, not the provider's own quota
				count. Antigravity use is not counted.</hx-p
			>
			{#if usage[selected].consumerListTruncated}
				<hx-p>A computer had too many sessions to list, so the top list may miss some.</hx-p>
			{/if}
			{#each hubUsageCoverage(usage.coverage) as line (line)}
				<hx-p>{line}</hx-p>
			{/each}
		</hx-div>
	</hx-div>
</hx-section>
