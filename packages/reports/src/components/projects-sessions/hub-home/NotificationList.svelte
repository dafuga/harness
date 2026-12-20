<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { HubGlobalAlerts, HubPageId } from './hubPagesShell.types';
	import {
		formatMissingSources,
		summarizeNotifications
	} from '$reports/lib/projects-sessions/hub-home/NotificationsFactory';
	import type { NotificationSourceKey } from '$reports/lib/projects-sessions/hub-home/NotificationsFactory.types';
	let {
		alerts,
		go,
		onOpenVault,
		missingSources
	}: {
		alerts: HubGlobalAlerts | null | undefined;
		go: (page: HubPageId) => void;
		onOpenVault?: () => void;
		missingSources?: readonly NotificationSourceKey[];
	} = $props();
	const summary = $derived(summarizeNotifications(alerts, { missingSources }));
</script>

<hx-div
	class="oh-notices"
	data-part="NotificationList"
	data-harness-component="notification-list"
	role="region"
	aria-label="Alerts"
>
	{#if summary.unavailable}
		<hx-p role="status">Notifications unavailable.</hx-p>
	{:else}
		{#each summary.groups as group (group.id)}
			{#if group.action === 'vault'}
				{#if onOpenVault}
					<hx-button
						type="button"
						onclick={() => {
							onOpenVault?.();
						}}>{group.label}</hx-button
					>
				{:else}
					<hx-p>{group.label}</hx-p>
				{/if}
			{:else if group.action === 'tasks'}
				<hx-button type="button" onclick={() => go('tasks')}>{group.label}</hx-button>
			{:else if group.action === 'reminders'}
				<hx-button type="button" onclick={() => go('reminders')}>{group.label}</hx-button>
			{:else}
				<hx-p>{group.label}</hx-p>
			{/if}
		{/each}
		{#if summary.missing.length}
			<hx-p role="status">{formatMissingSources(summary.missing)}</hx-p>
		{/if}
		{#if !summary.groups.length && !summary.missing.length}
			<hx-p>No new notifications.</hx-p>
		{/if}
	{/if}
</hx-div>
