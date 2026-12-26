<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { asset } from '$app/paths';
	import { getContext, onMount, setContext, tick } from 'svelte';
	import { createRemoteHostStore } from '../../lib/stores/networking-security/remoteHost.svelte';
	import { createRemotePhoneStore } from '../../lib/stores/networking-security/remotePhone.svelte';
	import { createWorkspaceStore } from '../../lib/stores/projects-sessions/workspace.svelte';
	import {
		nativeAccountContext,
		remoteContext
	} from '../../models/development-tooling/Environment.types';
	import type {
		Environment,
		NativeAccountContext
	} from '../../models/development-tooling/Environment.types';
	import { ProjectSyncService } from '../../services/projects-sessions/ProjectSyncService';
	import { isWorkspacePath } from '../../utils/projects-sessions/workspaceRoute';
	import { sharedNativeHome } from '../../lib/stores/projects-sessions/nativeHome.svelte';
	import ProjectGate from './ProjectGate.svelte';
	import DesktopHome from './DesktopHome.svelte';
	import RemoteConnection from '../networking-security/RemoteConnection.svelte';
	import WorkspaceShell from './WorkspaceShell.svelte';
	import '../../lib/styles/workspace.css';
	import '../../lib/styles/design.css';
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
	/**
	 * Paired with a computer this phone has reached before, and which is away now. One it never
	 * reached has nothing saved, and a copy still kept here would be another computer's.
	 */
	const away = $derived(phoneState === 'offline' && Boolean(remote.phone.status?.lastOnlineAt));
	const connectionFailed = $derived(
		phone &&
			!phoneReady &&
			!away &&
			(phoneState === 'offline' || (!phoneState && !!remote.phone.error))
	);

	$effect(() => {
		if (needsConnection) phoneReady = false;
		/** Home and the Vault open without the computer, and stay open while it is asked again. */
		if (phone && away) phoneReady = true;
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

	let overview = $state(false);
	onMount(() => {
		const environment = account.environment;
		if (!environment) return;
		workspace.connect(environment.bridge, environment);
		available = Boolean(environment.bridge);
		const show = () => {
			if (isWorkspacePath(location.pathname)) void workspace.navigate(location.pathname, false);
		};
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
	><title>Harness{workspace.snapshot ? ' · ' + workspace.snapshot.project.name : ''}</title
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
{:else if native}
	<DesktopHome
		{workspace}
		surface={phone ? 'phone' : 'mac'}
		accountName={account.accountName}
		signOut={account.signOut}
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
