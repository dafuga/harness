<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Modal from '$reports/components/Modal.svelte';
	import { readProjectApps } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
	import type { AppViewerReader } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
	import AppPage from './AppPage.svelte';
	import type { AppEnvironmentItem } from './BrowserBar.types';

	let {
		projectId,
		projectName,
		allowedHosts,
		readApps = readProjectApps,
		initialOpen = false,
		onClose
	}: {
		projectId: string;
		projectName: string;
		allowedHosts?: readonly string[];
		readApps?: AppViewerReader;
		initialOpen?: boolean;
		onClose?: () => void;
	} = $props();

	let openOverride = $state<boolean | null>(null);
	const isOpen = $derived(openOverride ?? initialOpen);
	let loaded = $state(false);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let environments = $state<readonly AppEnvironmentItem[]>([]);
	let selectedEnvId = $state<string | null>(null);
	let openInSecureBrowser = $state(false);
	let seq = 0;

	async function load(preferredEnvironment?: string | null) {
		const id = ++seq;
		loading = true;
		error = null;
		const res = await readApps({ projectId, projectName, allowedHosts, preferredEnvironment });
		if (id !== seq) return;
		loading = false;
		loaded = true;
		if (!res.ok) {
			environments = [];
			selectedEnvId = null;
			openInSecureBrowser = false;
			error = res.message;
			return;
		}
		environments = res.environments;
		selectedEnvId = res.selectedEnvironmentId;
		openInSecureBrowser = res.openInSecureBrowser;
	}

	function close() {
		seq++;
		openOverride = false;
		loaded = false;
		loading = false;
		error = null;
		environments = [];
		selectedEnvId = null;
		openInSecureBrowser = false;
		onClose?.();
	}

	$effect(() => {
		void projectId;
		void allowedHosts;
		if (!isOpen) return;
		void load();
		return () => {
			seq++;
		};
	});
</script>

<hx-button type="button" data-action="open-app" onclick={() => (openOverride = true)}
	>Open App</hx-button
>
{#if isOpen}
	<Modal
		isOpen
		title={projectName}
		summary="App viewer"
		variant="section"
		clampTitle
		onClose={close}
	>
		<AppPage
			{projectId}
			{projectName}
			{environments}
			initialEnvironmentId={selectedEnvId}
			{allowedHosts}
			loading={loading || !loaded}
			{error}
			{openInSecureBrowser}
			onPickEnvironment={(envId) => void load(envId)}
			onReload={(envId) => void load(envId)}
		/>
	</Modal>
{/if}
