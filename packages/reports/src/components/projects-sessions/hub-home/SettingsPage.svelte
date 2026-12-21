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
	import HubPageState from './HubPageState.svelte';
	import ListGroup from './ListGroup.svelte';
	import SettingRow from './SettingRow.svelte';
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
		onLogout,
		loading = false,
		unavailable = false,
		empty = false,
		retry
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
	{#if loading}<HubPageState kind="loading" />
	{:else if unavailable}<HubPageState kind="unavailable" {retry} />
	{:else if empty}<HubPageState kind="empty" title="Settings are not available" text="Sign in to change them." />
	{:else}
	{#if subtitle}<hx-p class="settings-sub">{subtitle}</hx-p>{/if}
	<ListGroup title="Tasks">
		<SettingRow
			name="Split work and personal"
			help="Show the work and personal icons beside search."
			value={preferences.split}
			changed={(split) => change({ ...preferences, split: split === true })}
		/>
		<SettingRow
			name="Layout"
			help="How the Tasks page is drawn."
			value={preferences.layout}
			options={[
				{ label: 'Board', value: 'board' },
				{ label: 'List', value: 'list' }
			]}
			changed={(layout) => change({ ...preferences, layout: layout === 'list' ? 'list' : 'board' })}
		/>
		{#if !saved}<hx-p class="settings-alert" role="alert">
				This choice will reset when the app closes.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Appearance">
		<SettingRow
			name="Colours"
			help="Used on every device."
			value={appearance}
			options={[
				{ label: 'Dark', value: 'dark' },
				{ label: 'Light', value: 'light' }
			]}
			changed={chooseAppearance}
		/>
		{#if !appearanceSaved}<hx-p class="settings-alert" role="alert">
				Not saved; this choice resets when the page reloads.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Notifications">
		<SettingRow
			name="Notifications"
			help="On this Mac and your iPhone."
			value={pushToggleValue}
			status={formatDeviceNotificationStatus(pushStatus)}
			changed={onTogglePush ? (next) => onTogglePush(next === true) : undefined}
		/>
		<SettingRow
			name="Quiet hours"
			help={formatQuietHoursHelp(quietWindow)}
			value={notificationPreferences ? quietWindow.enabled : null}
			status={notificationPreferences ? undefined : 'Unavailable'}
			changed={notificationChange && notificationPreferences
				? (enabled) =>
						notificationChange({
							...notificationPreferences,
							quiet: { ...quietWindow, enabled: enabled === true }
						})
				: undefined}
		/>
		<SettingRow
			name="30-minute digest"
			help="Group quiet updates into one message."
			value={notificationPreferences ? notificationPreferences.digest : null}
			status={notificationPreferences ? undefined : 'Unavailable'}
			changed={notificationChange && notificationPreferences
				? (digest) => notificationChange({ ...notificationPreferences, digest: digest === true })
				: undefined}
		/>
		{#if !notificationSaved}<hx-p class="settings-alert" role="alert">
				This choice will reset when the app closes.
			</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Agents">
		<SettingRow
			name="Default agent"
			help="Opens when you tap Ask in chat or the chat button."
			value={selectedAgent}
			options={agentItems}
			control="select"
			selectId="set-agent"
			changed={agentChange
				? (id) =>
						agentChange({
							defaultAgentId: typeof id === 'string' ? id : null,
							defaultModel: selectedModel
						})
				: undefined}
		/>
		<SettingRow
			name="Model for new tasks"
			help="You can change it on each task."
			value={selectedModel}
			options={modelItems}
			control="select"
			selectId="set-model"
			changed={agentChange
				? (model) =>
						agentChange({
							defaultAgentId: selectedAgent,
							defaultModel: typeof model === 'string' ? model : null
						})
				: undefined}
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
	{/if}
</hx-div>
