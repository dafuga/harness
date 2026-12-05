<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		heading: 'People',
		scopeHref: '#all-projects',
		scopeLabel: 'All projects',
		members: [
			{ name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' },
			{ name: 'Maya Chen', detail: 'Joined 12 Nov', role: 'Maintainer' },
			{ name: 'Luis Ortega', detail: 'Invited 2 days ago', role: 'Viewer', status: 'Pending' }
		]
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import ProjectFilter from '../shared-primitives/ProjectFilter.svelte';
	import HubMembersMemberRow from './HubMembersMemberRow.svelte';

	type MemberView = {
		name: string;
		detail: string;
		role: string;
		status?: string;
		invite?: { status: 'pending'; invitedAt: string };
	};

	let {
		heading,
		scopeHref,
		scopeLabel,
		members
	}: {
		heading: string;
		scopeHref: string;
		scopeLabel: string;
		members: MemberView[];
	} = $props();

	// A pending invitation shows the Pending badge; detail and role stay as the caller gave them.
	function toRow(member: MemberView) {
		const status = member.invite?.status === 'pending' ? 'Pending' : member.status;
		return { name: member.name, detail: member.detail, role: member.role, status };
	}

	const rows = $derived(members.map(toRow));
</script>

<hx-section class="people-card" data-harness-component="hub-members-people-list">
	<hx-div class="people-head">
		<SectionHeading label={heading} />
		<hx-a class="scope-link" href={scopeHref}>
			<ProjectFilter label={scopeLabel} />
		</hx-a>
	</hx-div>
	<HubMembersMemberRow members={rows} />
</hx-section>

<style>
	.people-card {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--hx-color-border);
		border-radius: 12px;
		background: var(--hx-color-surface);
	}

	.people-head {
		display: flex;
		box-sizing: border-box;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 18px 20px;
	}

	.scope-link {
		display: inline-flex;
		align-items: center;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-info-ink);
		text-decoration: none;
	}

	/* Both artboards draw the scope link heavier than the shared filter does. */
	.people-card :global(.project-filter-label) {
		font-weight: 500;
	}

	@media (max-width: 600px) {
		/* Phone artboard: the card, its rows and the avatars sit on the page's warm ground. */
		.people-card {
			border-radius: 16px;
			background: var(--hx-color-background);
		}

		.people-card :global(.person-list-item) {
			background: var(--hx-color-background);
		}

		.people-card :global(.avatar) {
			background: var(--hx-color-primary-wash);
			color: var(--hx-color-primary-ink);
		}

		.people-card :global(.project-filter-label) {
			font-weight: 600;
			line-height: 20px;
		}

		.people-card :global(.project-filter-icon) {
			display: none;
		}

		.people-head {
			min-height: 53px;
			padding: 4px 8px 4px 16px;
		}

		.scope-link {
			min-height: 44px;
			padding: 0 8px;
		}

		/* Phone artboard: the role is plain bold text in the row, not a pill. */
		.people-card :global([data-harness-component='role-and-status-badge']) {
			min-width: 0;
			height: auto;
			padding: 0;
			border-radius: 0;
			background: transparent;
			color: var(--hx-color-text-supporting);
			font-size: 13px;
			font-weight: 600;
			line-height: 18px;
		}

		.people-card :global(.person-list-item) {
			gap: 12px;
			min-height: 72px;
			padding: 14px 16px;
		}
	}
</style>
