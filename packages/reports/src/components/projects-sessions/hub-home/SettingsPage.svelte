<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { PushQuietHours } from '../../../../../../src/utils/projects-sessions/webPushContract.types';
	import {
		formatDeviceNotificationStatus,
		formatDigestSummary,
		formatLinkedComputersStatus,
		formatQuietHoursSummary,
		type TaskPreferences
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import ListGroup from './ListGroup.svelte';
	import SettingRow from './SettingRow.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let {
		preferences,
		saved,
		change,
		notificationPreferences,
		notificationSaved = true,
		notificationChange,
		deviceSettings,
		accountPanel,
		settingsPanel,
		children
	}: {
		preferences: TaskPreferences;
		saved: boolean;
		change: (next: TaskPreferences) => void;
		notificationPreferences?: { quiet: PushQuietHours; digest: 'off' | '30m' | 'daily' };
		notificationSaved?: boolean;
		notificationChange?: (next: { quiet: PushQuietHours; digest: 'off' | '30m' | 'daily' }) => void;
		deviceSettings?: {
			notifications?: 'on' | 'off' | 'blocked' | 'install' | 'unsupported' | null;
			linkedComputers?: { total: number; online: number } | null;
		};
		accountPanel?: Snippet;
		settingsPanel?: Snippet;
		children?: Snippet;
	} = $props();

	const digestOptions = [
		{ label: 'Off', value: 'off' },
		{ label: '30 min', value: '30m' },
		{ label: 'Daily', value: 'daily' }
	];

	function setQuietEnabled(enabled: string | boolean) {
		if (!notificationPreferences || !notificationChange) return;
		notificationChange({
			...notificationPreferences,
			quiet: { ...notificationPreferences.quiet, enabled: enabled === true }
		});
	}

	function setDigest(digest: string | boolean) {
		if (!notificationPreferences || !notificationChange) return;
		const next = digest === 'off' || digest === 'daily' ? digest : '30m';
		notificationChange({ ...notificationPreferences, digest: next });
	}
</script>

<hx-div class="oh-page settings" data-harness-component="settings-page">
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
		{#if !saved}<hx-p class="settings-alert" role="alert"
				>This choice will reset when the app closes.</hx-p
			>{/if}
	</ListGroup>
	{#if notificationPreferences}
		<ListGroup title="Notifications">
			<SettingRow
				name="Quiet hours"
				help="Hold non-urgent alerts during your Lisbon quiet window."
				value={notificationPreferences.quiet.enabled}
				disabled={!notificationChange}
				changed={notificationChange ? setQuietEnabled : undefined}
			/>
			<SettingRow
				name="Quiet window"
				help="Europe/Lisbon schedule applied to decision alerts."
				value={formatQuietHoursSummary(notificationPreferences.quiet)}
			/>
			<SettingRow
				name="Digest"
				help={formatDigestSummary(notificationPreferences.digest)}
				value={notificationPreferences.digest}
				options={digestOptions}
				disabled={!notificationChange}
				changed={notificationChange ? setDigest : undefined}
			/>
			{#if !notificationSaved}<hx-p class="settings-alert" role="alert"
					>Notification preferences will reset when the app closes.</hx-p
				>{/if}
		</ListGroup>
	{/if}
	{#if deviceSettings}
		<ListGroup title="Devices">
			<SettingRow
				name="Browser notifications"
				help="Push alert status on this device."
				value={deviceSettings.notifications === undefined || deviceSettings.notifications === null
					? null
					: formatDeviceNotificationStatus(deviceSettings.notifications)}
			/>
			<SettingRow
				name="Linked computers"
				help="Computers currently paired with this Hub."
				value={deviceSettings.linkedComputers === undefined ||
				deviceSettings.linkedComputers === null
					? null
					: formatLinkedComputersStatus(deviceSettings.linkedComputers)}
			/>
		</ListGroup>
	{/if}
	<AppearanceSettings />
	{#if settingsPanel}{@render settingsPanel()}{/if}
	{@render children?.()}
	{#if accountPanel}<ListGroup title="Account">{@render accountPanel()}</ListGroup>{/if}
</hx-div>

<style>
	.oh-page.settings {
		--oh-card: var(--hx-color-surface);
		--oh-line: var(--hx-color-border);
		--oh-muted: var(--hx-color-text-muted);
		--oh-warn: var(--hx-color-warning);
		--oh-ok: var(--hx-color-success);
		--oh-info: var(--hx-color-info);
		color: var(--hx-color-text);
		gap: var(--hx-space-20);
		width: min(100%, 760px);
		box-sizing: border-box;
		margin: 0 auto;
		padding-bottom: var(--hx-space-96);
	}
	.oh-page.settings :global(.oh-group) {
		padding: var(--hx-space-18) var(--hx-space-20);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.oh-page.settings :global(.oh-group-head) {
		padding-bottom: var(--hx-space-12);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		margin-bottom: var(--hx-space-4);
	}
	.oh-page.settings :global(.oh-group-head h2) {
		font-size: var(--hx-type-size-base);
		color: var(--hx-color-text);
	}
	.oh-page.settings:focus-visible,
	.oh-page.settings :global(:focus-visible) {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	.settings-alert {
		margin: var(--hx-space-8) 0 0;
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-sm);
	}
</style>
