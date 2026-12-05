<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ksaybbnrkw -->
<!-- @harness-view overview -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Select from '$shared/shared-primitives/Select.svelte';
	import type { DesignCanvasPage } from '$reports/utils/planning-collaboration/designCanvas.types';
	import type { ProjectSummary } from 'collaboration';
	import LoginPanel from '../../../components/accounts-access/login-panel/LoginPanel.svelte';
	import HubDesignsDesignCanvasList from '../../../components/planning-collaboration/HubDesignsDesignCanvasList.svelte';
	import HubDesignsPageShell from '../../../components/planning-collaboration/HubDesignsPageShell.svelte';
	import HubFrame from '../../../components/shared-primitives/HubFrame.svelte';
	import type { CanvasListItem } from '../../../components/shared-primitives/CanvasListRow.types';
	import { browserContext } from '../../../utils/development-tooling/browserContext';

	const { api, session, projects } = browserContext();
	const actor = $derived(session.actor?.id);
	let projectRead = $state<{ actor: string; value: ProjectSummary[] | null }>();
	let canvasRead = $state<{
		actor: string;
		project: string;
		value: DesignCanvasPage | null;
	}>();
	const projectResult = $derived(projectRead?.actor === actor ? projectRead?.value : undefined);
	const requestedProject = $derived(page.url.searchParams.get('project'));
	const selectedProject = $derived(
		requestedProject === null
			? projectResult?.length === 1
				? projectResult[0].id
				: ''
			: (projectResult?.find(({ id }) => id === requestedProject)?.id ?? '')
	);
	const designs = $derived(
		canvasRead?.actor === actor && canvasRead?.project === selectedProject
			? canvasRead?.value
			: undefined
	);
	const rows = $derived<CanvasListItem[]>(
		designs?.canvases.map(({ name, title, artboards }) => ({
			id: name,
			title,
			artboardCount: artboards,
			status: { text: 'Review unavailable', tone: 'neutral' }
		})) ?? []
	);

	const home = resolve('/');
	const navigation = [
		{ label: 'Home', href: home },
		{ label: 'Tasks', href: `${home}?page=tasks` },
		{ label: 'Reminders', href: `${home}?page=reminders` },
		{ label: 'Agents', href: `${home}?page=agents` },
		{ label: 'Projects', href: `${home}?page=projects` },
		{ label: 'Scheduled', href: `${home}?page=scheduled` },
		{ label: 'Plans', href: `${home}?page=plans` }
	];
	const settings = { label: 'Settings', href: resolve('/settings') };

	// Placeholder owner: Tracker wfgz1w8wb6. No Hub write action exists for either operation.
	const writes: {
		newDesign: () => void;
		changeReviewStatus: (canvasId: string, status: CanvasListItem['status']) => void;
	} = {
		newDesign: () => {},
		changeReviewStatus: () => {}
	};

	$effect(() => {
		const account = actor;
		projectRead = undefined;
		if (!account) return;
		let current = true;
		projects.list().then(
			(value) => {
				if (current) projectRead = { actor: account, value };
			},
			() => {
				if (current) projectRead = { actor: account, value: null };
			}
		);
		return () => {
			current = false;
		};
	});

	$effect(() => {
		const account = actor;
		const project = selectedProject;
		if (!account || !project) return;
		let current = true;
		canvasRead = undefined;
		api.get<DesignCanvasPage>(`/api/projects/${encodeURIComponent(project)}/designs`).then(
			(value) => {
				if (current) canvasRead = { actor: account, project, value };
			},
			() => {
				if (current) canvasRead = { actor: account, project, value: null };
			}
		);
		return () => {
			current = false;
		};
	});

	function selectProject(project: string) {
		const search = new URLSearchParams({ project });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- append the query to the resolved route
		void goto(resolve('/(planning-collaboration)/designs') + `?${search}`, { noScroll: true });
	}

	function openCanvas(canvas: string) {
		if (!designs || !selectedProject) return;
		const { branch, commit } = designs;
		const search = new URLSearchParams({ branch, commit });
		void goto(
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- append the revision to the resolved route
			resolve('/projects/[projectId]/designs/[[canvas]]', { projectId: selectedProject, canvas }) +
				`?${search}`
		);
	}
</script>

<svelte:head><title>Harness · Designs</title></svelte:head>

{#if actor}
	<HubDesignsPageShell
		items={navigation}
		{settings}
		onNewDesign={writes.newDesign}
		newDesignDisabled
	>
		{#if projectResult && projectResult.length > 1}
			<hx-div class="project-scope" role="search" aria-label="Filter designs by project">
				<Select label="Project" bind:value={() => selectedProject, selectProject}>
					<hx-option value="">Choose a project</hx-option>
					{#each projectResult as project (project.id)}
						<hx-option value={project.id}>{project.name}</hx-option>
					{/each}
				</Select>
			</hx-div>
		{/if}
		{#if projectResult === undefined}
			<hx-p class="muted" role="status">Loading projects…</hx-p>
		{:else if projectResult === null}
			<hx-p role="alert">Couldn’t load projects. Refresh to try again.</hx-p>
		{:else if projectResult.length === 0}
			<hx-p class="muted">No shared projects yet.</hx-p>
		{:else if !selectedProject}
			<hx-p class="muted">Choose a project to see its designs.</hx-p>
		{:else if designs === undefined}
			<hx-p class="muted" role="status">Loading designs…</hx-p>
		{:else if designs === null}
			<hx-p role="alert">Couldn’t load this project’s designs. Refresh to try again.</hx-p>
		{:else if rows.length === 0}
			<hx-p class="muted">No design canvases in this project.</hx-p>
		{:else}
			<HubDesignsDesignCanvasList items={rows} onSelect={openCanvas} />
		{/if}
		<hx-p class="write-status muted">Creating designs is unavailable in Hub.</hx-p>
	</HubDesignsPageShell>
{:else}
	<HubFrame section="Designs">
		<hx-h1>Harness · Designs</hx-h1>
		<LoginPanel reason="Sign in to browse project designs." />
	</HubFrame>
{/if}

<style>
	.project-scope {
		margin-block-end: var(--hx-space-16);
	}

	.write-status {
		margin-block-start: var(--hx-space-16);
	}
</style>
