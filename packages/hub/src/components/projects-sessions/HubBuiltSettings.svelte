<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	const host = workspaceHost();
	import SettingsPage from '$reports/components/projects-sessions/hub-home/SettingsPage.svelte';
	import type {
		AgentPreferences,
		NotificationPreferences,
		SignedInDeviceRow,
		TaskPreferences
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory.types';
	import {
		forgetHubPush,
		readHubPush,
		turnOffHubPush,
		turnOnHubPush
	} from '../../lib/networking-security/hubPush';
	import type { HubPushReading } from '../../lib/networking-security/hubPush.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';

	import {
		loadSettingsComputers,
		loadSettingsDevices,
		removeSettingsDevice
	} from './hubSettingsHost';
	import type { HubBuiltSettingsProps } from './hubSettingsHost.types';

	let { agents, preferences, onPreferencesChange, storage }: HubBuiltSettingsProps = $props();
	import { pageActions } from '../../../../engine/src/lib/development-tooling/pageActions';
	import { views, pageIO } from './HubRootPage.views';
	import type { HubPushSettings } from '../../lib/networking-security/hubPush.types';
	import { pageApi } from './hubHomeClient';
	const { session, api: transport } = browserContext();
	const run = pageActions('settings', views.bindings.settings!, pageIO(transport));
	const api = pageApi('settings');
	const accountId = $derived(session.actor?.id);

	let taskPrefs = $state<TaskPreferences>(
		untrack(() => preferences) ?? { split: true, layout: 'board' }
	);
	let taskSaved = $state(true);
	let localDigest = $state(false);
	let notificationSaved = $state(true);
	let agentPrefs = $state<AgentPreferences>({ defaultAgentId: null, defaultModel: null });
	let agentSaved = $state(true);

	let push = $state<HubPushReading | null>(null);
	let pushLoaded = $state(false);
	let devices = $state<SignedInDeviceRow[] | null>(null);
	let computers = $state<{ total: number; online: number } | null>(null);
	let error = $state('');
	let busy = $state(false);

	$effect(() => {
		const actor = accountId;
		taskPrefs = storage.readTaskPreferences(actor);
		localDigest = storage.readNotificationPreferences(actor).digest;
		agentPrefs = storage.readAgentPreferences(actor);
		taskSaved = notificationSaved = agentSaved = true;
		error = '';
		devices = computers = push = null;
		pushLoaded = false;
		if (!actor) return;
		void loadSettingsDevices(api).then(
			(rows) => accountId === actor && (devices = rows),
			() => accountId === actor && (devices = null)
		);
		void loadSettingsComputers(api).then(
			(summary) => accountId === actor && (computers = summary),
			() => accountId === actor && (computers = null)
		);
		void readHubPush(api).then(
			(reading) => accountId === actor && ((push = reading), (pushLoaded = true)),
			() => accountId === actor && (pushLoaded = true)
		);
	});

	function changeTasks(next: TaskPreferences) {
		taskPrefs = next;
		taskSaved = host ? host.change(next) : storage.saveTaskPreferences(accountId, next);
		onPreferencesChange?.(next);
	}

	function changeAgents(next: AgentPreferences) {
		agentPrefs = next;
		agentSaved = storage.saveAgentPreferences(accountId, next);
	}

	async function runPush(failure: string, work: () => Promise<HubPushReading | null>) {
		if (busy) return;
		const actor = accountId;
		busy = true;
		error = '';
		try {
			const next = await work();
			if (accountId === actor) push = next;
		} catch {
			if (accountId === actor) error = failure;
		} finally {
			busy = false;
		}
	}

	function togglePush(enabled: boolean) {
		if (!push) return;
		const current = push;
		if (enabled) {
			void runPush('Notifications could not be turned on. Try again.', () =>
				turnOnHubPush(api, current.settings)
			);
			return;
		}
		void runPush('Notifications could not be turned off. Try again.', () => turnOffHubPush(api));
	}

	function changeNotifications(next: NotificationPreferences) {
		if (next.digest !== localDigest) {
			localDigest = next.digest;
			notificationSaved = storage.saveNotificationPreferences(accountId, next);
		}
		if (!push) return;
		const q = push.settings.quiet;
		const same =
			q.enabled === next.quiet.enabled && q.start === next.quiet.start && q.end === next.quiet.end;
		if (same) return;
		const current = push;
		void runPush('Quiet hours were not saved. Try again.', async () => ({
			...current,
			settings: (await run('changeNotifications', next, {})).reply as HubPushSettings
		}));
	}

	async function removeDevice(id: string) {
		const actor = accountId;
		if (!actor || busy) return;
		busy = true;
		error = '';
		try {
			await removeSettingsDevice(api, id);
			const rows = await loadSettingsDevices(api);
			if (accountId === actor) devices = rows;
		} catch {
			if (accountId === actor) error = 'Could not remove this device. Try again.';
		} finally {
			busy = false;
		}
	}

	function logout() {
		void forgetHubPush(api)
			.catch(() => {})
			.then(() => session.signOut());
	}

	const notificationPreferences = $derived<NotificationPreferences | undefined>(
		push ? { quiet: push.settings.quiet, digest: localDigest } : undefined
	);
	const pushToggleHandler = $derived(
		push && (push.device === 'on' || push.device === 'off') ? togglePush : undefined
	);
</script>

{#if error}<hx-p class="settings-host-error" role="alert">{error}</hx-p>{/if}
<SettingsPage
	preferences={taskPrefs}
	saved={taskSaved}
	change={changeTasks}
	accountName={session.actor?.name}
	{notificationPreferences}
	{notificationSaved}
	notificationChange={push ? changeNotifications : undefined}
	onTogglePush={pushToggleHandler}
	deviceSettings={{
		notifications: push ? push.device : pushLoaded ? 'unsupported' : null,
		linkedComputers: computers
	}}
	{agents}
	agentPreferences={agentPrefs}
	{agentSaved}
	agentChange={changeAgents}
	{devices}
	onRemoveDevice={devices?.length ? (id) => void removeDevice(id) : undefined}
	onOpenComputers={computers && host ? () => host.navigate('computers') : undefined}
	onLogout={session.actor ? logout : undefined}
/>

<style>
	.settings-host-error {
		max-width: 720px;
		margin: 0 0 var(--hx-space-12);
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-sm);
	}
</style>
