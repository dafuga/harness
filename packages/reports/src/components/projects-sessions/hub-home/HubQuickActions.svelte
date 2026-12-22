<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HubGlobalAlerts, HubPageId } from './hubPagesShell.types';
	import { homeCosChat } from './hubHomeChatContext.svelte';
	import PageHeader from './PageHeader.svelte';
	import ScopeSwitch from './ScopeSwitch.svelte';
	import NotificationList from './NotificationList.svelte';
	import { summarizeNotifications } from '$reports/lib/projects-sessions/hub-home/notificationsView';
	import Modal from '$reports/components/shared-primitives/Modal.svelte';
	let {
		title,
		searchAction,
		meter,
		scope,
		scoped,
		pageScope,
		alerts,
		onScopeChange,
		onNavigate,
		onOpenVault,
		mockMode
	}: {
		title: string;
		searchAction: Snippet;
		meter?: Snippet;
		scope: HubScope;
		scoped: boolean;
		pageScope: boolean;
		alerts: HubGlobalAlerts;
		onScopeChange: (scope: HubScope) => void;
		onNavigate: (page: HubPageId) => void;
		onOpenVault?: () => void;
		mockMode: boolean;
	} = $props();
	const cos = homeCosChat();
	const summaryId = $props.id();
	const count = $derived(summarizeNotifications(alerts).count);
	let showing = $state(false);
	function go(page: HubPageId) {
		showing = false;
		onScopeChange('both');
		onNavigate(page);
	}
</script>

<PageHeader {title} shell embedded={pageScope}>
	{#if mockMode}<hx-span
			class="hs-mock"
			role="status"
			title="Simulated data: no real calls or charges">MOCK</hx-span
		>{/if}
	{#if pageScope}<hx-span class="hs-phone-title">{title}</hx-span>{/if}<hx-div class="oq-phone"
		>{@render searchAction()}{@render meter?.()}</hx-div
	>
	{#if scoped}<ScopeSwitch value={scope} onChange={onScopeChange} />{/if}
</PageHeader>
<hx-div class="oh-actions">
	<hx-span class="oh-summary" id={summaryId} role="status">
		{#if alerts.overloaded}Laptop overloaded {alerts.overloaded}.
		{/if}
		{alerts.needsYou} need you. {alerts.remindersDue}
		{alerts.remindersDue === 1 ? 'reminder' : 'reminders'} due.
	</hx-span>
	<hx-button
		type="button"
		aria-label={'Notifications, ' + count}
		aria-haspopup="dialog"
		aria-describedby={summaryId}
		onclick={() => (showing = true)}
	>
		<hx-svg
			viewBox="0 0 24 24"
			width="22"
			height="22"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			aria-hidden="true"><hx-svg-path d="M5 11a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 21h4" /></hx-svg
		>
		{#if count}<hx-span>{count}</hx-span>{/if}
	</hx-button>
	{#if cos}
		<hx-button
			class="chat"
			type="button"
			aria-label="Chat with Chief of Staff"
			onclick={(event) => cos.open(event.currentTarget)}
		>
			<hx-svg
				viewBox="0 0 24 24"
				width="22"
				height="22"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"><hx-svg-path d="M4 4h16v13h-9l-5 4v-4H4z" /></hx-svg
			>
		</hx-button>
	{/if}
</hx-div>
<Modal isOpen={showing} title="Notifications" variant="section" onClose={() => (showing = false)}>
	<NotificationList
		{alerts}
		{go}
		onOpenVault={onOpenVault
			? () => {
					showing = false;
					onOpenVault?.();
				}
			: undefined}
	/>
</Modal>
