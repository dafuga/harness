<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_5abwafs7gu -->
<script lang="ts" module>
	import CloseIconButton from '../CloseIconButton.svelte';
	import PageHeaderActions from '../PageHeaderActions.svelte';
	import ScheduleButton from '../ScheduleButton.svelte';

	export {
		exampleActions,
		inviteActions,
		addLoginActions,
		reviewActions,
		planDetailActions,
		computerDetailActions,
		newProjectActions,
		viewerActions,
		vaultImportActions
	};
</script>

{#snippet exampleActions()}
	<ScheduleButton label="Schedule" />
	<CloseIconButton label="Close" />
{/snippet}

{#snippet inviteActions()}
	<CloseIconButton label="Close" variant="plain" />
{/snippet}

{#snippet addLoginActions()}
	<PageHeaderActions variant="vault-add-login" label="Close" />
{/snippet}

{#snippet reviewActions()}
	<PageHeaderActions variant="vault-approval" label="Close" />
{/snippet}

{#snippet planDetailActions()}
	<PageHeaderActions variant="plan-detail" label="Close" />
{/snippet}

{#snippet computerDetailActions()}{/snippet}

{#snippet newProjectActions()}
	<PageHeaderActions variant="new-project-dialog" closeLabel="Close" />
{/snippet}

{#snippet viewerActions()}
	<PageHeaderActions variant="docked" label="Close" />
{/snippet}

{#snippet vaultImportActions()}
	<PageHeaderActions variant="vault-import" label="Close" />
{/snippet}
