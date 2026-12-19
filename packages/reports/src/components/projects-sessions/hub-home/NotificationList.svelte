<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { HubGlobalAlerts, HubPageId } from './hubPagesShell.types';
	let {
		alerts,
		go,
		onOpenVault
	}: { alerts: HubGlobalAlerts; go: (page: HubPageId) => void; onOpenVault?: () => void } =
		$props();
</script>

<hx-div
	class="oh-notices"
	data-harness-component="notification-list"
	role="region"
	aria-label="Alerts"
>
	{#if alerts.overloaded}<hx-p>Laptop overloaded {alerts.overloaded}</hx-p>{/if}
	{#if alerts.needsYou}<hx-button type="button" onclick={() => go('tasks')}
			>{alerts.needsYou} need you</hx-button
		>{/if}
	{#if alerts.remindersDue}<hx-button type="button" onclick={() => go('reminders')}
			>{alerts.remindersDue} {alerts.remindersDue === 1 ? 'reminder' : 'reminders'} due</hx-button
		>{/if}
	{#if onOpenVault && alerts.vaultPending}<hx-button
			type="button"
			onclick={() => {
				onOpenVault?.();
			}}>{alerts.vaultPending} waiting in Vault</hx-button
		>{/if}
	{#if !onOpenVault && alerts.vaultPending}<hx-p>{alerts.vaultPending} waiting in Vault</hx-p>{/if}
	{#if !alerts.overloaded && !alerts.needsYou && !alerts.remindersDue && !alerts.vaultPending}<hx-p
			>No new notifications.</hx-p
		>{/if}
</hx-div>
