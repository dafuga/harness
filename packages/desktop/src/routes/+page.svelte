<!-- @harness-tier page -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_gp2k2ksjwv -->
<script lang="ts">
	import { page } from '$app/state';
	import { getContext, onMount, setContext } from 'svelte';
	import { createRemoteHostStore } from '../lib/stores/networking-security/remoteHost.svelte';
	import { createRemotePhoneStore } from '../lib/stores/networking-security/remotePhone.svelte';
	import { createWorkspaceStore } from '../lib/stores/projects-sessions/workspace.svelte';
	import {
		nativeAccountContext,
		remoteContext
	} from '../models/development-tooling/Environment.types';
	import type {
		Environment,
		NativeAccountContext
	} from '../models/development-tooling/Environment.types';
	import { ProjectSyncService } from '../services/projects-sessions/ProjectSyncService';
	import { isWorkspacePath } from '../utils/projects-sessions/workspaceRoute';
	import TrackerInbox from '../components/development-tooling/tracker-inbox/TrackerInbox.svelte';
	import { phoneTrackerInboxSource } from '../lib/development-tooling/tracker-inbox/phoneTrackerInboxSource';
	import DesktopHome from '../components/projects-sessions/DesktopHome.svelte';
	import RemoteConnection from '../components/networking-security/RemoteConnection.svelte';
	import WorkspaceShell from '../components/projects-sessions/WorkspaceShell.svelte';
	import '../lib/styles/workspace.css';
	import '../lib/styles/design.css';
	const account = getContext<NativeAccountContext>(nativeAccountContext);
	const inbox = $derived(
		account.environment?.tracker
			? phoneTrackerInboxSource(account.environment.tracker)
			: account.environment?.bridge?.trackerInbox
	);
	const workspace = createWorkspaceStore();
	const remote = {
		host: createRemoteHostStore(workspace),
		phone: createRemotePhoneStore(workspace)
	};
	setContext(remoteContext, remote);
	const phone = $derived(account.environment?.kind === 'capacitor');
	const needsOnly = $derived(page.url.searchParams.get('view') === 'needs-you');
	/** The phone offers Project Overview after the Hub confirms this account may read it. */
	let overview = $state(false);
	onMount(() => {
		/** One adapter per runtime: the desktop preload, the phone's native plugin, or neither. */
		const environment = account.environment;
		if (!environment) return;
		workspace.connect(environment.bridge, environment);
		const show = () => {
			if (isWorkspacePath(location.pathname)) void workspace.navigate(location.pathname, false);
		};
		/**
		 * A phone reads nothing of a computer before it is reached; its connection starts those
		 * reads. The phone's own Hub account is read at once, paired or not.
		 */
		if (environment.bridge && (!environment.phone || environment.account)) {
			void workspace.loadProjects();
			show();
		}
		const sync = new ProjectSyncService({ refresh: () => workspace.loadProjects() });
		if (account.signedIn) sync.start();
		const releaseOverview = environment.account ? offerOverview(environment) : undefined;
		void remote.host.start();
		void remote.phone.start();
		window.addEventListener('popstate', show);
		return () => {
			window.removeEventListener('popstate', show);
			releaseOverview?.();
			sync.stop();
			overview = false;
			remote.host.dispose();
			remote.phone.dispose();
			workspace.connect(undefined);
		};
	});

	function offerOverview(environment: Environment): () => void {
		const bridge = environment.bridge;
		let active = true;
		const read = bridge?.projectOverview;
		void read?.().then(
			() => {
				if (active) overview = Boolean(bridge?.projectOverview);
			},
			() => {}
		);
		const off = bridge?.onCacheStatus?.(({ status }) => {
			if (status === 'denied') overview = Boolean(bridge?.projectOverview);
		});
		return () => {
			active = false;
			off?.();
		};
	}
</script>

<svelte:head
	><title
		>Harness{workspace.snapshot
			? ' · ' + workspace.snapshot.project.name
			: needsOnly
				? ' · Needs you'
				: ''}</title
	></svelte:head
>
{#if workspace.snapshot}
	<WorkspaceShell {workspace} />
{:else if account.environment?.kind === 'web'}
	<hx-main class="browser-preview">
		<hx-h1>Harness</hx-h1>
		<hx-p>Browser preview · read-only. Open the desktop app to choose a local project.</hx-p>
	</hx-main>
{:else}
	<DesktopHome
		{workspace}
		{needsOnly}
		surface={phone ? 'phone' : 'mac'}
		{overview}
		accountName={account.accountName}
		signOut={account.signOut}
		phone={phone || workspace.remote.host ? connection : undefined}
		unread={phone ? savedInbox : undefined}
	/>
{/if}
{#if workspace.error}<hx-p class="error" role="alert">{workspace.error}</hx-p>{/if}

{#snippet connection()}<RemoteConnection {workspace} inline={phone} />{/snippet}
{#snippet savedInbox()}{#if inbox}<TrackerInbox source={inbox} mode="phone" home />{/if}{/snippet}

<style>
	.browser-preview {
		padding: var(--hx-space-40) var(--hx-space-24);
		text-align: center;
	}
</style>
