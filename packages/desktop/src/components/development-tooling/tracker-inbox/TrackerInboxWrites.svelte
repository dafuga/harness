<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_trkinbox08 -->
<script lang="ts">
	import type {
		InboxWriteView,
		TrackerInboxSource
	} from '../../../models/development-tooling/TrackerInbox.types';
	import HtmlButton from '$shared/shared-primitives/atoms/HtmlButton.svelte';
	import HtmlH2 from '$shared/shared-primitives/atoms/HtmlH2.svelte';
	import HtmlLi from '$shared/shared-primitives/atoms/HtmlLi.svelte';
	import HtmlP from '$shared/shared-primitives/atoms/HtmlP.svelte';
	import HtmlSection from '$shared/shared-primitives/atoms/HtmlSection.svelte';
	import HtmlSpan from '$shared/shared-primitives/atoms/HtmlSpan.svelte';
	import HtmlUl from '$shared/shared-primitives/atoms/HtmlUl.svelte';
	import HtmlDiv from '$shared/shared-primitives/atoms/HtmlDiv.svelte';

	let {
		source,
		writes,
		onchanged
	}: {
		source: TrackerInboxSource;
		writes: InboxWriteView[];
		onchanged: () => Promise<void>;
	} = $props();

	const stateLabels = {
		pending: 'Pending',
		acknowledged: 'Acknowledged',
		conflict: 'Conflict',
		rejected: 'Rejected'
	} as const;

	let discarding = $state<string | null>(null);
	let busy = $state(false);

	async function discard(intentId: string) {
		if (busy) return;
		busy = true;
		try {
			await source.discard(intentId);
			discarding = null;
			await onchanged();
		} finally {
			busy = false;
		}
	}
</script>

<HtmlSection class="writes" aria-label="Write states">
	<HtmlH2>Your writes</HtmlH2>
	{#if writes.length === 0}
		<HtmlP class="meta">Nothing is waiting to sync.</HtmlP>
	{:else}
		<HtmlUl class="plain">
			{#each writes as write (write.intentId)}
				<HtmlLi class="write" data-state={write.state}>
					<HtmlSpan class="state">{stateLabels[write.state]}</HtmlSpan>
					<HtmlSpan>{write.label}</HtmlSpan>
					{#if write.discardable}
						{#if discarding === write.intentId}
							<HtmlDiv class="buttons">
								<HtmlSpan class="meta">Discard it? It will not reach the Tracker.</HtmlSpan>
								<HtmlButton type="button" disabled={busy} onclick={() => discard(write.intentId)}>
									Confirm discard
								</HtmlButton>
								<HtmlButton type="button" class="quiet" onclick={() => (discarding = null)}>
									Keep it
								</HtmlButton>
							</HtmlDiv>
						{:else}
							<HtmlButton type="button" class="quiet" onclick={() => (discarding = write.intentId)}>
								Review and discard
							</HtmlButton>
						{/if}
					{/if}
				</HtmlLi>
			{/each}
		</HtmlUl>
	{/if}
</HtmlSection>

<style>
	:global(.writes) {
		display: grid;
		gap: var(--hx-space-8);
	}
	:global(.writes h2) {
		margin: 0;
		font-size: var(--hx-type-size-sm);
	}
	:global(.plain) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--hx-space-8);
	}
	:global(.write) {
		display: grid;
		gap: var(--hx-space-4);
	}
	:global(.state) {
		font-weight: var(--hx-style-weight-semibold);
		margin-right: var(--hx-space-6);
	}
	:global(.meta) {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		margin: 0;
	}
	:global(.buttons) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-6);
		align-items: center;
	}
	:global(.writes button) {
		font: inherit;
		padding: var(--hx-space-6) var(--hx-space-10);
		border-radius: var(--hx-radius-small);
		border: var(--hx-border-thin) solid var(--hx-color-primary);
		background: transparent;
		color: var(--hx-color-text);
		justify-self: start;
	}
	:global(.writes button.quiet) {
		border-color: var(--hx-color-border);
	}
</style>
