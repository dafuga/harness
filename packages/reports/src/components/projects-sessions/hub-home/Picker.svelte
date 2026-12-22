<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './Picker.css';
	import Modal from '../../shared-primitives/Modal.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { PickerGroup } from './Picker.types';

	let {
		label,
		face,
		groups,
		loading = false,
		onPick
	}: {
		/** What is being picked. */
		label: string;
		/** The words on the button that opens the list. */
		face: string;
		groups: PickerGroup[];
		loading?: boolean;
		onPick?: (id: string) => void;
	} = $props();

	let open = $state(false);

	function pick(id: string): void {
		open = false;
		onPick?.(id);
	}
</script>

<hx-div class="picker" data-part="Picker">
	{#if loading}
		<EmptyMessage kind="loading" text="Loading…" />
	{:else}
		<hx-button
			type="button"
			class="picker-face"
			aria-haspopup="dialog"
			aria-expanded={open}
			aria-label={`${label}: ${face}. Change`}
			onclick={() => (open = true)}>{face}</hx-button
		>
	{/if}
</hx-div>

{#if open}
	<Modal isOpen title={label} onClose={() => (open = false)}>
		{#each groups as group, index (group.heading ?? index)}
			{#if group.heading}<hx-h3 class="picker-heading">{group.heading}</hx-h3>{/if}
			<hx-div class="picker-items">
				{#each group.items as item (item.id)}
					<hx-button
						type="button"
						class="picker-item"
						aria-pressed={group.chosen === item.id}
						disabled={item.disabled || !onPick}
						onclick={() => pick(item.id)}
						><hx-strong>{item.label}</hx-strong>{#if item.quiet}<hx-span>{item.quiet}</hx-span
							>{/if}</hx-button
					>
				{/each}
			</hx-div>
		{:else}
			<EmptyMessage kind="empty" text="Nothing to pick yet." />
		{/each}
	</Modal>
{/if}
