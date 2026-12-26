<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import { clock, panelWords } from './PrivateBrowserViewer';
	import type { PrivateBrowserViewerView } from './PrivateBrowserViewer.types';

	let {
		view,
		computerName,
		agentName,
		left,
		reloadable,
		canUseSavedCard = false,
		cardStatus = '',
		onTake,
		onHandBack,
		onUseSavedCard,
		onReload,
		onEnd
	}: {
		view: PrivateBrowserViewerView;
		computerName: string;
		agentName?: string;
		/** Milliseconds this person still has control. */
		left: number;
		/** The page can still be loaded another way, by the person in control. */
		reloadable: boolean;
		canUseSavedCard?: boolean;
		cardStatus?: string;
		onTake: () => void;
		onHandBack: () => void;
		onUseSavedCard?: () => void;
		onReload: () => void;
		onEnd: () => void;
	} = $props();

	const words = $derived(panelWords(view));
	const facts = $derived([...(agentName ? [['Agent', agentName]] : []), ['Computer', computerName]]);
	const controlling = $derived(view.state === 'controlling');
	const first = $derived(view.state !== 'held' || view.status?.held === 'start');
</script>

<hx-aside class="pb-panel" aria-label="Browser controls" data-part="PrivateBrowserPanel">
	<hx-div class="pb-say">
		<hx-h2>{words.title}</hx-h2>
		<hx-p
			>{words.text}{#if words.fits}<hx-span class="pb-small">{' '}The page fits your screen while you have control.</hx-span
				>{/if}{#if controlling}<hx-span class="pb-desk">{' '}Click the page and type. Click outside it to stop typing there.</hx-span
				>{/if}</hx-p
		>
		{#if controlling}
			<hx-p class="pb-left"
				><hx-span>Time left</hx-span> <hx-strong>{clock(left)}</hx-strong></hx-p
			>
		{/if}
		{#if view.failed}<hx-p class="pb-failed" role="alert">That did not work. Try again.</hx-p>{/if}
		{#if cardStatus}<hx-p class="pb-card-status" role="status">{cardStatus}</hx-p>{/if}
		<hx-div class="pb-row">
			{#if controlling}
				<hx-button type="button" class="pb-main" onclick={onHandBack}>Hand back</hx-button>
				{#if canUseSavedCard && onUseSavedCard}
					<hx-button type="button" onclick={onUseSavedCard}>Use saved card</hx-button>
				{/if}
			{:else if view.state === 'taking-control'}
				<hx-button type="button" disabled>Taking control…</hx-button>
			{:else}
				<hx-button type="button" class="pb-main" onclick={onTake}
					>{first ? 'Take control' : 'Take control again'}</hx-button
				>
			{/if}
		</hx-div>
	</hx-div>
	<DetailList rows={facts} rowKey={([name]) => name} grouped={false} className="pb-facts">
		{#snippet label([name])}{name}{/snippet}
		{#snippet children([, value])}{value}{/snippet}
	</DetailList>
	<hx-div class="pb-other">
		{#if reloadable}
			<hx-button type="button" onclick={onReload}>Page not working?</hx-button>
		{/if}
		<hx-button type="button" class="pb-end" onclick={onEnd}>Close and save browser</hx-button>
	</hx-div>
</hx-aside>
