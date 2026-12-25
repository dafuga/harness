<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { RemoteBrowserStatus } from '../../../../../remote/src/index';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';

	let {
		address,
		lease,
		left,
		onPage,
		onExtend
	}: {
		address?: string;
		/** Only while this person has control. */
		lease?: RemoteBrowserStatus['lease'];
		/** Milliseconds this person still has control. */
		left: number;
		onPage: (to: 'back' | 'forward' | 'reload') => void;
		onExtend: () => void;
	} = $props();

	const steps = [
		['back', 'chevron-left', 'Back'],
		['forward', 'chevron-right', 'Forward'],
		['reload', 'refresh', 'Reload']
	] as const;
</script>

<hx-div class="pb-bar" data-part="PrivateBrowserBar">
	{#if lease}
		{#each steps as [to, icon, name] (to)}
			<hx-button type="button" class="pb-icon" title={name} aria-label={name} onclick={() => onPage(to)}>
				<HarnessIcon name={icon} />
			</hx-button>
		{/each}
	{/if}
	<hx-span class="pb-address"
		><HarnessIcon name="lock" size={16} /><hx-span>{address || 'No page shown'}</hx-span></hx-span
	>
</hx-div>
{#if lease && left <= 60_000}
	<hx-div class="pb-soon" role="alert">
		<hx-span
			><hx-strong>Less than a minute left.</hx-strong>
			{lease.extendable
				? 'Do you need longer?'
				: 'Hand back soon, or the result is checked as it is.'}</hx-span
		>
		{#if lease.extendable}
			<hx-button type="button" onclick={onExtend}>Add 5 minutes</hx-button>
		{/if}
	</hx-div>
{/if}
