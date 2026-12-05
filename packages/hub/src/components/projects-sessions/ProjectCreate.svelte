<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kiwx5uumot -->
<script lang="ts">
	import Select from '$shared/Select.svelte';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import HubNewProjectDialogConnectedAccountNote from '../planning-collaboration/HubNewProjectDialogConnectedAccountNote.svelte';
	import HubNewProjectDialogProjectNameField from '../planning-collaboration/HubNewProjectDialogProjectNameField.svelte';
	import ProjectCreateStyles from './ProjectCreateStyles.svelte';
	import type {
		GithubRepositoryOption,
		GithubStatus
	} from '../../models/accounts-access/HubAuth.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	let { created }: { created: (projectId: string) => void } = $props();
	const { projects } = browserContext();
	let github = $state<GithubStatus | null>(null);
	let repositories = $state<GithubRepositoryOption[]>([]);
	let truncated = $state(false);
	let repository = $state('');
	let name = $state('');
	let error = $state('');
	let saving = $state(false);
	onMount(() => void load());
	async function load() {
		try {
			github = await projects.github();
			if (!github.connected) return;
			const listed = await projects.repositories();
			repositories = listed.repositories;
			truncated = listed.truncated;
		} catch {
			error = 'Couldn’t load the GitHub connection or repositories. Try again shortly.';
		}
	}
	/** Only a repository the server listed can be chosen, and the server checks it again. */
	async function create() {
		if (saving || !repository || !name.trim()) return;
		saving = true;
		error = '';
		try {
			const project = await projects.create({
				name: name.trim(),
				repositoryId: Number(repository)
			});
			created(project.id);
		} catch (cause) {
			error =
				cause instanceof Error && 'code' in cause && cause.code === 'repository-denied'
					? 'Choose a GitHub repository you administer.'
					: 'Couldn’t create the project. Try again shortly.';
		} finally {
			saving = false;
		}
	}
</script>

<ProjectCreateStyles />
<hx-div class="project-create">
	{#if !github}<hx-div class="project-create-body"
			><hx-p class="muted">{error || 'Checking the GitHub connection…'}</hx-p></hx-div
		>
	{:else if !github.configured}<hx-div class="project-create-body"
			><hx-p class="muted" role="status">Project creation isn’t set up yet.</hx-p></hx-div
		>{:else if !github.connected}<hx-div class="project-create-body"
			><hx-p>
				A project shares one GitHub repository. Connect GitHub first. The server checks that you
				administer the repository; nothing typed on this page proves access.
			</hx-p>
			<hx-a
				class="outline gold"
				href={resolve('/api/[...path]', { path: 'github/connect' })}
				data-sveltekit-reload>Connect GitHub</hx-a
			></hx-div
		>{:else}<hx-form
			class="project-create-form"
			onsubmit={(event) => {
				event.preventDefault();
				void create();
			}}
		>
			<hx-div class="project-create-body">
				<hx-label class="project-create-repository"
					>Repository<Select label="Repository" bind:value={repository} required
						><hx-option value="">Choose a repository</hx-option
						>{#each repositories as item (item.id)}<hx-option value={String(item.id)}
								>{item.owner}/{item.name}</hx-option
							>{/each}</Select
					></hx-label
				>
				<HubNewProjectDialogProjectNameField
					label="Project name"
					bind:value={name}
					maxlength={80}
				/>
				<hx-button class="project-create-submit" disabled={saving || !repository || !name.trim()}
					>Create project</hx-button
				>
				{#if error}<hx-p class="error" role="alert">{error}</hx-p>{/if}
			</hx-div>
			<hx-div class="project-create-foot">
				<HubNewProjectDialogConnectedAccountNote
					text={`Connected as ${github.login}. The server checks again that you administer the repository.${truncated ? ' Only the first repositories are listed.' : ''}`}
				/>
			</hx-div>
		</hx-form>{/if}
</hx-div>
