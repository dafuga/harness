<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ProjectSummary } from 'collaboration';
	import { ProjectSyncService } from '$desktop/services/projects-sessions/ProjectSyncService';
	import Modal from '$shared/Modal.svelte';
	import HubFrame from '../shared-primitives/HubFrame.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import ProjectCreate from './ProjectCreate.svelte';
	import ProjectList from './ProjectList.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { readOverview, watchWhileVisible } from '../../routes/tracker-overview/overviewClient';
	import type { OverviewOutcome } from '../../routes/tracker-overview/overviewClient.types';

	const { session, projects } = browserContext();
	let list = $state<ProjectSummary[] | null>(null);
	let listFailure = $state<'setup' | 'read' | null>(null);
	const actor = $derived(session.actor?.id ?? null);
	const configured = $derived(session.status?.configured === true);
	let overview = $state<OverviewOutcome | null>(null);
	const owned = $derived(overview?.kind === 'owner' ? overview : null);
	let overviewAsked = 0;
	let overviewController: AbortController | undefined;
	let asked = 0;
	const github = new URLSearchParams(location.search).get('github');
	let creating = $state(false);

	async function readOwnerOverview(id: string) {
		const turn = ++overviewAsked;
		overviewController?.abort();
		overviewController = new AbortController();
		const value = await readOverview(fetch, overviewController.signal);
		if (turn === overviewAsked && id === actor) overview = value;
	}

	async function refreshOverview() {
		const before = actor;
		await session.check();
		if (before && actor === before) await readOwnerOverview(before);
	}

	$effect(() => {
		const id = actor;
		overview = null;
		if (!id) return;
		void readOwnerOverview(id);
		const stop = watchWhileVisible(() => void refreshOverview());
		return () => {
			overviewAsked++;
			overviewController?.abort();
			stop();
		};
	});

	async function load(id: string) {
		const turn = ++asked;
		try {
			const value = await projects.list();
			if (turn !== asked || id !== actor) return;
			list = value;
			listFailure = null;
		} catch (cause) {
			if (turn !== asked || id !== actor) return;
			listFailure =
				cause instanceof Error && 'code' in cause && cause.code === 'collaboration-disabled'
					? 'setup'
					: 'read';
		}
	}

	$effect(() => {
		const id = actor;
		list = null;
		listFailure = null;
		if (id) void load(id);
		return () => asked++;
	});

	async function refresh() {
		const before = actor;
		await session.check();
		if (actor && actor === before) await load(actor);
	}

	$effect(() => {
		if (!configured) return;
		const sync = new ProjectSyncService({ refresh });
		sync.start();
		return () => sync.stop();
	});

	function open(projectId: string) {
		location.assign(
			resolve('/projects/[projectId]/harness/[...path]', { projectId, path: 'pages' })
		);
	}
</script>

<HubFrame>
	<hx-h1>Shared projects</hx-h1>
	{#if !session.actor}
		<LoginPanel />
	{:else}
		{#if list}
			<hx-div class="hub-actions">
				<hx-button
					type="button"
					class="primary"
					aria-haspopup="dialog"
					onclick={() => (creating = true)}>New project</hx-button
				>
			</hx-div>
		{/if}
		<ProjectList projects={list} failure={listFailure} overview={Boolean(owned)} />
		{#if github === 'connected'}
			<hx-p class="muted" role="status">GitHub is connected.</hx-p>
		{:else if github === 'failed'}
			<hx-p class="error" role="alert">GitHub could not be connected. Try again.</hx-p>
		{/if}
		<Modal open={creating} title="New project" variant="text" onClose={() => (creating = false)}>
			<ProjectCreate created={open} />
		</Modal>
	{/if}
</HubFrame>
