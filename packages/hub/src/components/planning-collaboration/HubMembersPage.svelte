<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-view overview -->
<!-- @harness-uid u_ym5z6dobbj -->
<script module lang="ts">
	import { example as peopleExample } from './HubMembersPeopleList.svelte';
	import { example as inviteExample } from './HubMembersInviteSomeoneButton.svelte';
	import { HubMembersPage as sidebarExample } from '../shared-primitives/Sidebar.examples/HubMembersPage';
	import { HubMembersPage as headerExample } from '../shared-primitives/PageHeader.examples/HubMembersPage';

	/** The approved HubMembersPage artboard as props. */
	export const example = {
		sidebar: sidebarExample,
		title: headerExample.title,
		inviteLabel: inviteExample.label,
		people: peopleExample
	};
</script>

<script lang="ts">
	import Sidebar from '../shared-primitives/Sidebar.svelte';
	import PageHeader from '../shared-primitives/PageHeader.svelte';
	import HubMembersInviteSomeoneButton from './HubMembersInviteSomeoneButton.svelte';
	import HubMembersPeopleList from './HubMembersPeopleList.svelte';
	import type { HubMembersPageProps } from './HubMembersPage.types';

	let {
		sidebar = example.sidebar,
		title = example.title,
		inviteLabel = example.inviteLabel,
		people = example.people,
		onInvite
	}: HubMembersPageProps = $props();
</script>

<svelte:head><title>{title}</title></svelte:head>

<hx-section data-harness-view="hub-members-page" class="members-page">
	<Sidebar {...sidebar}>
		<hx-div class="members-content">
			<hx-div class="members-head">
				<PageHeader {title} variant="heading">
					{#snippet actions()}
						<HubMembersInviteSomeoneButton
							label={inviteLabel}
							onActivate={onInvite}
							ariaHaspopup={onInvite ? 'dialog' : undefined}
						/>
					{/snippet}
				</PageHeader>
			</hx-div>
			<hx-div class="members-main">
				<HubMembersPeopleList {...people} />
			</hx-div>
		</hx-div>
	</Sidebar>
</hx-section>

<style>
	.members-page {
		position: relative;
		display: flex;
		min-height: 640px;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
	}

	.members-content {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 28px;
		width: 100%;
		padding: 32px 48px;
	}

	.members-head :global([data-harness-component='page-header'].page-header) {
		width: 100%;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}

	@media (max-width: 600px) {
		.members-page {
			display: block;
			min-height: 620px;
			background: var(--hx-color-surface);
		}

		.members-content {
			gap: 0;
			padding: 0;
		}

		.members-head :global([data-harness-component='page-header'].page-header) {
			flex-wrap: wrap;
			gap: 12px;
		}

		.members-main {
			padding: 16px;
		}
	}
</style>
