<!-- @harness-tier page -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_gp2k2ksjwv -->
<script lang="ts">
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { getContext, onMount, setContext, tick } from 'svelte';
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
	import { sharedNativeHome } from '../lib/stores/projects-sessions/nativeHome.svelte';
	import ProjectGate from '../components/projects-sessions/ProjectGate.svelte';
	import DesktopHome from '../components/projects-sessions/DesktopHome.svelte';
	import HubAssemblyHome from '../components/projects-sessions/HubAssemblyHome.svelte';
	import RemoteConnection from '../components/networking-security/RemoteConnection.svelte';
	import WorkspaceShell from '../components/projects-sessions/WorkspaceShell.svelte';
	import '../lib/styles/workspace.css';
	import '../lib/styles/design.css';
	const account = getContext<NativeAccountContext>(nativeAccountContext);
	const source = sharedNativeHome();
	const workspace = createWorkspaceStore();
	const remote = {
		host: createRemoteHostStore(workspace),
		phone: createRemotePhoneStore(workspace)
	};
	setContext(remoteContext, remote);
	let available = $state(false);
	const kind = $derived(account.environment?.kind);
	const phone = $derived(kind === 'capacitor');
	const native = $derived(phone || (kind === 'electron' && account.signedIn));
	// Mac only: the shared Hub assembly runs on Electron with the signed-in Hub bridge. The
	// phone and web preview keep the existing home exactly as before.
	const macHubRequest = $derived(
		kind === 'electron' ? account.environment?.bridge?.hubRequest : undefined
	);
	const needsOnly = $derived(page.url.searchParams.get('view') === 'needs-you');
	const phoneState = $derived(remote.phone.status?.state);
	let phoneReady = $state(false);
	let retrying = $state(false);
	const needsConnection = $derived(
		phoneState === 'unpaired' ||
			phoneState === 'revoked' ||
			phoneState === 'pairing' ||
			phoneState === 'pending-approval'
	);
	const loading = $derived(
		phone
			? !phoneReady && (!phoneState || phoneState === 'connecting' || phoneState === 'online')
			: native && !source?.settled
	);
	const connectionFailed = $derived(
		phone && !phoneReady && (phoneState === 'offline' || (!phoneState && !!remote.phone.error))
	);

	// Keep the initial board covered through the first online read. Later connection changes
	// belong in the board's Connection dialog, which must stay mounted while a user pairs.
	$effect(() => {
		if (needsConnection) phoneReady = false;
		if (!phone || phoneReady || phoneState !== 'online') return;
		let active = true;
		void tick()
			.then(() => source?.sync())
			.then(() => {
				if (!active || remote.phone.status?.state !== 'online') return;
				phoneReady = true;
			});
		return () => void (active = false);
	});

	/** The phone offers Project Overview after the Hub confirms this account may read it. */
	let overview = $state(false);
	onMount(() => {
		/** One adapter per runtime: the desktop preload, the phone's native plugin, or neither. */
		const environment = account.environment;
		if (!environment) return;
		workspace.connect(environment.bridge, environment);
		available = Boolean(environment.bridge);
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

	async function retryConnection() {
		if (retrying) return;
		retrying = true;
		try {
			await account.environment?.tracker?.refresh().catch(() => undefined);
			await remote.phone.retry();
		} finally {
			retrying = false;
		}
	}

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
{:else if connectionFailed || loading}
	<hx-main class="startup-status">
		<hx-div class="startup-content">
			<hx-img src={asset('/favicon.svg')} alt="Harness" width="40" height="40" />
			{#if connectionFailed}
				<hx-p role="alert">Could not reach your Mac.</hx-p>
				<hx-button
					type="button"
					class="startup-retry"
					disabled={retrying || remote.phone.busy}
					onclick={() => void retryConnection()}
				>
					Try again
				</hx-button>
			{:else}
				<hx-div class="startup-content" role="status">
					<hx-span class="startup-spinner" aria-hidden="true"></hx-span>
					<hx-span>Loading Harness…</hx-span>
				</hx-div>
			{/if}
		</hx-div>
	</hx-main>
{:else if phone && needsConnection}
	<hx-main class="startup-status">
		<hx-div class="startup-content startup-connection">
			<hx-img src={asset('/favicon.svg')} alt="Harness" width="40" height="40" />
			{@render connection()}
			<hx-details>
				<hx-summary>Signed in with Google</hx-summary>
				<hx-button type="button" onclick={account.signOut}>Sign out</hx-button>
			</hx-details>
		</hx-div>
	</hx-main>
{:else if native && macHubRequest && !needsOnly}
	<HubAssemblyHome hubRequest={macHubRequest} fallback={desktopHome} />
{:else if native}
	<DesktopHome
		{workspace}
		{needsOnly}
		surface={phone ? 'phone' : 'mac'}
		{overview}
		accountName={account.accountName}
		signOut={account.signOut}
		phone={phone || workspace.remote.host ? connection : undefined}
	/>
{:else}
	<ProjectGate
		{available}
		{overview}
		busy={workspace.busy}
		open={() => void workspace.openProject()}
		projects={workspace.projects}
		choose={(projectId) => void workspace.switchProject(projectId)}
		phone={available && workspace.remote.host ? connection : undefined}
	/>
{/if}
{#if workspace.error && !loading && !connectionFailed}
	<hx-p class="error" role="alert">{workspace.error}</hx-p>
{/if}
{#snippet connection()}<RemoteConnection {workspace} inline={phone} />{/snippet}
{#snippet desktopHome()}
	<DesktopHome
		{workspace}
		{needsOnly}
		surface="mac"
		{overview}
		accountName={account.accountName}
		signOut={account.signOut}
		phone={workspace.remote.host ? connection : undefined}
	/>
{/snippet}
