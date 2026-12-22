<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { actionLabel } from '../../lib/factories/ComputersFactory';
	import type { ComputerModeButtonsProps } from './ComputersPage.types';

	let { card, pendingComputerId, pendingAction, onModeIntent }: ComputerModeButtonsProps = $props();
</script>

{#each card.availableActions as action (action)}
	{@const isPending = pendingComputerId === card.id && pendingAction === action}
	{@const label = actionLabel(action, card.status)}
	<hx-button
		type="button"
		class={action === 'resume' ? 'hx-btn is-primary' : 'hx-btn'}
		disabled={pendingComputerId === card.id}
		onclick={() => onModeIntent?.(card, action)}>{isPending ? `${label}…` : label}</hx-button
	>
{/each}
