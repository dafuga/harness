<!-- @harness-uid u_tmxfhdfwvt -->
<script module lang="ts">
	export const example: { chips: { label: string; leading: 'monitor' | 'dot' }[] } = {
		chips: [
			{ label: 'Laptop overloaded', leading: 'monitor' },
			{ label: '3 need you', leading: 'dot' },
			{ label: '2 reminders due', leading: 'dot' },
			{ label: '1 login needed', leading: 'dot' }
		]
	};
</script>

<script lang="ts">
	import AttentionChip from '../shared-primitives/AttentionChip.svelte';

	let {
		chips
	}: {
		chips: { label: string; leading: 'monitor' | 'dot' }[];
	} = $props();
</script>

<div class="hub-reminders-attention-chips">
	{#each chips as chip, index (index)}
		<AttentionChip label={chip.label} leading={chip.leading} />
	{/each}
</div>

<style>
	.hub-reminders-attention-chips {
		box-sizing: border-box;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
		max-width: 100%;
	}

	@media (max-width: 600px) {
		.hub-reminders-attention-chips {
			gap: var(--hx-space-6);
		}
	}
</style>
