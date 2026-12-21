<!-- @harness-uid u_compmodeact -->
<script lang="ts">
	import { actionLabel } from '../../../lib/factories/ComputersFactory';
	import type {
		ComputerCard,
		ComputerModeAction
	} from '../../../lib/factories/ComputersFactory.types';

	let {
		card,
		pendingComputerId = null,
		pendingAction = null,
		onModeIntent
	}: {
		card: ComputerCard;
		pendingComputerId?: string | null;
		pendingAction?: ComputerModeAction | null;
		onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
	} = $props();
</script>

<div class="hx-actions">
	{#each card.availableActions as action (action)}
		{@const isPending = pendingComputerId === card.id && pendingAction === action}
		{@const label = actionLabel(action, card.status)}
		<button
			type="button"
			class="hx-btn"
			class:is-primary={action === 'resume'}
			disabled={pendingComputerId === card.id}
			onclick={() => onModeIntent?.(card, action)}>{isPending ? `${label}…` : label}</button
		>
	{/each}
</div>
