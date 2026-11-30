<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_jn5w4wj4m5 -->
<script lang="ts">
	import EmptyState from '$reports/components/explorer-ui/explorer-kit/EmptyState.svelte';
	import type { HomeSubscription } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { missingQuotaProviders } from './hubHomePresentation';
	import HubHomeSkeleton from './HubHomeSkeleton.svelte';
	import HubQuotaSubscription from './HubQuotaSubscription.svelte';
	let {
		quota,
		now,
		connected,
		reload
	}: { quota: HomeSubscription[] | null; now: number; connected: boolean; reload: () => void } =
		$props();
</script>

{#if quota === null}
	<HubHomeSkeleton rows={5} />
{:else if !quota.length}
	<EmptyState as="div" className="po-empty hh-empty">
		<hx-p
			>{connected
				? 'No subscriptions reported yet. Harness reads usage from Claude Code, Codex, and Google Antigravity on your Mac.'
				: 'Connect subscriptions in the Harness Mac app.'}</hx-p
		>
		<hx-button type="button" class="po-action" onclick={reload}>Check for readings</hx-button>
	</EmptyState>
{:else}
	<hx-div class="hh-q-compact">
		{#each quota as subscription (subscription.id)}
			<HubQuotaSubscription {subscription} {now} />
		{/each}
	</hx-div>
	<hx-details class="hh-q-details">
		<hx-summary>Subscription details</hx-summary>
		<hx-div class="hh-q-panels">
			{#each quota as subscription (subscription.id)}
				<HubQuotaSubscription {subscription} {now} detailed {reload} />
			{/each}
			<hx-div class="po-empty hh-empty hh-q-add">
				<hx-p
					><hx-strong class="hh-q-add-title">Add a subscription</hx-strong> Another provider account appears
					once a Mac signed in to it reports its usage.</hx-p
				>
				<hx-button type="button" class="po-action" onclick={reload}>Check for readings</hx-button>
			</hx-div>
		</hx-div>
	</hx-details>
	{#each missingQuotaProviders(quota) as provider (provider)}
		<hx-p class="po-sessions">{provider} quota is unknown.</hx-p>
	{/each}
{/if}
