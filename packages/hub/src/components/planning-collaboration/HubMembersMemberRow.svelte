<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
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
		<hx-div class="member-row">
			<PersonListItem name={member.name} detail={member.detail} role={member.role} />
			{#if member.status}
				<hx-span class="member-status-chip">{member.status}</hx-span>
			{/if}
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
		position: relative;
		display: block;
		box-sizing: border-box;
		width: 100%;
	}

	/* Sits on the row's middle line, left of the role badge (20px row padding + 112px badge + 16px gap). */
	.member-status-chip {
		position: absolute;
		top: calc(50% - 9.5px);
		right: 148px;
		display: inline-flex;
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
</style>
