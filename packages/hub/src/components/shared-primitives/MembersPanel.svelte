<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pmdjhvtebz -->
<!-- @harness-view overview -->
<script lang="ts">
	import Modal from '$shared/Modal.svelte';
	import Pill from '../../../../reports/src/components/explorer-ui/explorer-kit/Pill.svelte';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import type { ProjectMembership, ProjectSummary } from 'collaboration';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import InvitationForm from '../projects-sessions/invitation-form/InvitationForm.svelte';
	let { projectId }: { projectId: string } = $props();
	const { projects } = browserContext();
	let project = $state<ProjectSummary | null>(null);
	let membership = $state<ProjectMembership>({ members: [], pendingInvitations: [] });
	let error = $state('');
	/** The invitation form opens in a dialog over the member list. */
	let inviting = $state(false);
	let latestRead = 0;
	async function refreshMembership() {
		const read = ++latestRead;
		try {
			const roster = await projects.membership(projectId);
			if (read !== latestRead) return;
			membership = roster;
			error = '';
		} catch (cause) {
			if (read !== latestRead) return;
			membership = { members: [], pendingInvitations: [] };
			error = String(cause);
		}
	}
	onMount(async () => {
		try {
			project = await projects.get(projectId);
			if (project.role === 'owner') await refreshMembership();
		} catch (cause) {
			error = String(cause);
		}
	});
</script>

<hx-h1>{project ? `Members of ${project.name}` : 'Members'}</hx-h1>
{#if error}<hx-p class="error" role="alert">{error}</hx-p>{/if}
{#if project}{#if project.role === 'owner'}<hx-div class="hub-actions">
			<hx-button
				type="button"
				class="primary"
				aria-haspopup="dialog"
				onclick={() => (inviting = true)}>Invite someone</hx-button
			>
		</hx-div>{/if}
	<hx-section class="hub-list" aria-labelledby="hub-members-title">
		<hx-div class="hub-list-head">
			<hx-h2 id="hub-members-title">People</hx-h2>
			<hx-a href={resolve('/projects')} data-sveltekit-reload>All projects</hx-a>
		</hx-div>
		{#if membership.members.length || membership.pendingInvitations.length}<hx-ul>
				{#each membership.members as item (item.actorId)}<hx-li class="hub-list-row">
						<hx-span class="hub-list-name"
							><hx-strong>{item.name}</hx-strong><hx-small>{item.email}</hx-small></hx-span
						><hx-span class="hub-list-meta member-role">{item.role}</hx-span>
					</hx-li>{/each}
				{#each membership.pendingInvitations as invite (invite.id)}<hx-li class="hub-list-row">
						<hx-span class="hub-list-name"><hx-small>{invite.email}</hx-small></hx-span>
						<hx-span class="hub-list-meta">
							<hx-span class="member-role">{invite.role}</hx-span>
							<Pill variant="chip">Pending</Pill>
						</hx-span>
					</hx-li>{/each}
			</hx-ul>{:else}<hx-p class="hub-list-empty">No members are listed.</hx-p>{/if}
	</hx-section>
	{#if project.role !== 'owner'}<hx-p class="muted"
			>Only an owner of this project invites people.</hx-p
		>{/if}
	<Modal open={inviting} title="Invite someone" variant="text" onClose={() => (inviting = false)}
		><InvitationForm {projectId} onCreated={() => void refreshMembership()} /></Modal
	>{/if}

<style>
	.member-role {
		text-transform: capitalize;
	}
</style>
