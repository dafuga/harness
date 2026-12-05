<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hjvbf6hvfd -->
<script module lang="ts">
	export const example = {
		members: [
			{ name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' },
			{ name: 'Maya Chen', detail: 'Joined 12 Nov', role: 'Maintainer' },
			{ name: 'Luis Ortega', detail: 'Invited 2 days ago', role: 'Viewer', status: 'Pending' }
		]
	};
</script>

<script lang="ts">
	import PersonListItem from '../shared-primitives/PersonListItem.svelte';

	let {
		members
	}: {
		members: { name: string; detail: string; role: string; status?: string }[];
	} = $props();
</script>

<hx-section data-harness-component="hub-members-member-row">
	{#each members as member, index (index)}
		{#snippet pendingStatus()}
			<hx-span class="member-status-chip">{member.status}</hx-span>
		{/snippet}
		<hx-div class="member-row">
			<PersonListItem
				name={member.name}
				detail={member.detail}
				role={member.role}
				nameAdornment={member.status ? pendingStatus : undefined}
			/>
		</hx-div>
	{/each}
</hx-section>

<style>
	[data-harness-component='hub-members-member-row'] {
		display: block;
		box-sizing: border-box;
		width: 100%;
		max-width: 100%;
		overflow-x: hidden;
		background: var(--hx-color-surface);
	}

	.member-row {
		display: block;
		box-sizing: border-box;
		width: 100%;
	}

	/* Sits in the name line, immediately after the member name and before the detail. */
	.member-status-chip {
		display: inline-flex;
		flex: 0 0 auto;
		box-sizing: border-box;
		align-items: center;
		justify-content: center;
		min-width: 64px;
		height: 19px;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-warning-ink);
		font-size: 12px;
		font-weight: 700;
		line-height: 15px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		/* Phone artboard: the pending chip is outlined. */
		.member-status-chip {
			height: 22px;
			padding: 0 8px;
			border: 1px solid var(--hx-color-warning-line);
			font-weight: 600;
			line-height: 18px;
		}
	}
</style>
