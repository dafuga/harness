<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		applyAppTheme,
		readAppTheme,
		saveAppTheme
	} from '$reports/utils/shared-primitives/readAppTheme';
	import type { AppTheme } from '$reports/utils/shared-primitives/readAppTheme.types';
	import { webPushContract } from '../../../../../../src/utils/projects-sessions/webPushContract';
	import {
		collectModelOptions,
		formatDeviceNotificationStatus,
		formatQuietHoursHelp,
		formatSettingsSubtitle,
		normalizeAgentOptions,
		type SettingsPageProps
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import SettingsDevicesSection from './SettingsDevicesSection.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import '$reports/lib/styles/hub-home/settings-page.css';

	let {
		preferences,
		saved,
		change,
		accountName,
		notificationPreferences,
		notificationSaved = true,
		notificationChange,
		onTogglePush,
		deviceSettings,
		agents,
		modelOptions,
		agentPreferences,
		agentSaved = true,
		agentChange,
		devices,
		onRemoveDevice,
		onConnectDevice,
		onOpenComputers,
		onLogout
	}: SettingsPageProps = $props();

	let appearance = $state<AppTheme>('dark');
	let appearanceSaved = $state(true);
	onMount(() => {
		appearance = readAppTheme();
	});
	function chooseAppearance(next: string | boolean) {
		const theme: AppTheme = next === 'light' ? 'light' : 'dark';
		appearance = theme;
		applyAppTheme(theme);
		appearanceSaved = saveAppTheme(theme);
	}

	const quietWindow = $derived(
		notificationPreferences?.quiet ?? { ...webPushContract.defaultQuietHours }
	);
	const pushStatus = $derived(deviceSettings?.notifications ?? null);
	const pushToggleValue = $derived(
		onTogglePush && (pushStatus === 'on' || pushStatus === 'off') ? pushStatus === 'on' : null
	);
	const agentItems = $derived(normalizeAgentOptions(agents));
	const modelItems = $derived(
		collectModelOptions(agents, modelOptions).map((value) => ({ value, label: value }))
	);
	const selectedAgent = $derived(
		agentPreferences?.defaultAgentId &&
			agentItems.some((item) => item.value === agentPreferences.defaultAgentId)
			? agentPreferences.defaultAgentId
			: (agentItems[0]?.value ?? null)
	);
	const selectedModel = $derived(
		agentPreferences?.defaultModel &&
			modelItems.some((item) => item.value === agentPreferences.defaultModel)
			? agentPreferences.defaultModel
			: (modelItems[0]?.value ?? null)
	);
	const subtitle = $derived(
		formatSettingsSubtitle(accountName, Array.isArray(devices) ? devices.length : null)
	);
</script>

<hx-div class="oh-page settings" data-harness-component="settings-page" data-part="SettingsPage">
	{#if subtitle}<hx-p class="settings-sub">{subtitle}</hx-p>{/if}
	<ListGroup title="Tasks">
		<ListRow
			title="Split work and personal"
			quietLine="Show the work and personal icons beside search."
			control={{
				value: preferences.split,
				changed: (split) => change({ ...preferences, split: split === true })
			}}
		/>
		<ListRow
			title="Layout"
			quietLine="How the Tasks page is drawn."
			control={{
				value: preferences.layout,
				options: [
					{ label: 'Board', value: 'board' },
					{ label: 'List', value: 'list' }
				],
				changed: (layout) =>
					change({ ...preferences, layout: layout === 'list' ? 'list' : 'board' })
			}}
		/>
		{#if !saved}<hx-p class="settings-alert" role="alert">
				This choice will reset when the app closes.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Appearance">
		<ListRow
			title="Colours"
			quietLine="Used on every device."
			control={{
				value: appearance,
				options: [
					{ label: 'Dark', value: 'dark' },
					{ label: 'Light', value: 'light' }
				],
				changed: chooseAppearance
			}}
		/>
		{#if !appearanceSaved}<hx-p class="settings-alert" role="alert">
				Not saved; this choice resets when the page reloads.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Notifications">
		<ListRow
			title="Notifications"
			quietLine="On this Mac and your iPhone."
			control={{
				value: pushToggleValue,
				status: formatDeviceNotificationStatus(pushStatus),
				changed: onTogglePush ? (next) => onTogglePush(next === true) : undefined
			}}
		/>
		<ListRow
			title="Quiet hours"
			quietLine={formatQuietHoursHelp(quietWindow)}
			control={{
				value: notificationPreferences ? quietWindow.enabled : null,
				status: notificationPreferences ? undefined : 'Unavailable',
				changed:
					notificationChange && notificationPreferences
						? (enabled) =>
								notificationChange({
									...notificationPreferences,
									quiet: { ...quietWindow, enabled: enabled === true }
								})
						: undefined
			}}
		/>
		<ListRow
			title="30-minute digest"
			quietLine="Group quiet updates into one message."
			control={{
				value: notificationPreferences ? notificationPreferences.digest : null,
				status: notificationPreferences ? undefined : 'Unavailable',
				changed:
					notificationChange && notificationPreferences
						? (digest) =>
								notificationChange({ ...notificationPreferences, digest: digest === true })
						: undefined
			}}
		/>
		{#if !notificationSaved}<hx-p class="settings-alert" role="alert">
				This choice will reset when the app closes.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Agents">
		<ListRow
			title="Default agent"
			quietLine="Opens when you tap Ask in chat or the chat button."
			control={{
				value: selectedAgent,
				options: agentItems,
				as: 'select',
				id: 'set-agent',
				changed: agentChange
					? (id) =>
							agentChange({
								defaultAgentId: typeof id === 'string' ? id : null,
								defaultModel: selectedModel
							})
					: undefined
			}}
		/>
		<ListRow
			title="Model for new tasks"
			quietLine="You can change it on each task."
			control={{
				value: selectedModel,
				options: modelItems,
				as: 'select',
				id: 'set-model',
				changed: agentChange
					? (model) =>
							agentChange({
								defaultAgentId: selectedAgent,
								defaultModel: typeof model === 'string' ? model : null
							})
					: undefined
			}}
		/>
		{#if !agentSaved}<hx-p class="settings-alert" role="alert">
				This choice will reset when the app closes.
			</hx-p>{/if}
	</ListGroup>
	<SettingsDevicesSection
		{devices}
		linkedComputers={deviceSettings?.linkedComputers}
		{onRemoveDevice}
		{onConnectDevice}
		{onOpenComputers}
	/>
	{#if onLogout}
		<hx-div class="settings-logout">
			<hx-button type="button" class="settings-logout-btn" onclick={onLogout}>Log out</hx-button>
		</hx-div>
	{/if}
</hx-div>
