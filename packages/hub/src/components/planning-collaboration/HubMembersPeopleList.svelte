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

	let {
		heading,
		scopeHref,
		scopeLabel,
		members
	}: {
		heading: string;
		scopeHref: string;
		scopeLabel: string;
		members: { name: string; detail: string; role: string; status?: string }[];
	} = $props();
</script>

<hx-section class="people-card" data-harness-component="hub-members-people-list">
	<hx-div class="people-head">
		<SectionHeading label={heading} />
		<hx-a class="scope-link" href={scopeHref}>
			<ProjectFilter label={scopeLabel} />
		</hx-a>
	</hx-div>
	<HubMembersMemberRow {members} />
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

	@media (max-width: 600px) {
		.people-card {
			border-radius: 16px;
		}

		.people-head {
			min-height: 52px;
			padding: 4px 8px 4px 16px;
		}

		.scope-link {
			min-height: 44px;
			padding: 0 8px;
		}
	}
</style>
