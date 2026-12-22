<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_d6hnpyq7mv -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import { hasWebLink } from '$reports/utils/strings/linkSegments';
	import type { HomeChoice } from './hubHomeChoices.types';
	import StateBox from './StateBox.svelte';
	import type { ListNotice } from './listRow.types';

	let {
		choices,
		busy = false,
		selected,
		compact = false,
		opensDialog = false,
		onpick,
		children,
		notice
	}: {
		choices: HomeChoice[];
		busy?: boolean;
		selected?: number;
		compact?: boolean;
		opensDialog?: boolean;
		onpick: (number: number, trigger: HTMLElement) => void;
		children?: Snippet;
		/** Loading or failed, in place of the choices. */
		notice?: ListNotice;
	} = $props();

	const available = $derived(
		choices.length >= 2 &&
			choices.length <= 4 &&
			choices.every(
				({ number, option }) => Number.isInteger(number) && number >= 1 && option.label.trim()
			) &&
			new Set(choices.map((entry) => entry.number)).size === choices.length
	);
	const recommended = $derived(choices.find((entry) => entry.option.recommended)?.number);
	const ordered = $derived(
		recommended === undefined
			? choices
			: [
					...choices.filter((entry) => entry.number === recommended),
					...choices.filter((entry) => entry.number !== recommended)
				]
	);
</script>

{#if notice}
	<hx-div data-part="ChoiceList">
		<StateBox {notice} />
	</hx-div>
{:else if available}
	<hx-div
		data-part="ChoiceList"
		class="hh-choices"
		class:hh-choices-compact={compact}
		role="group"
		aria-label="Choose an answer"
	>
		{#each ordered as { number, option } (number)}
			{@const linkedLabel = hasWebLink(option.label)}
			{@const linkedEffect = !compact && option.effect && hasWebLink(option.effect)}
			{#if linkedLabel || linkedEffect}
				<hx-div
					class="hh-choice hh-choice-linked"
					data-chosen={busy && number === selected ? true : undefined}
					data-recommended={number === recommended || undefined}
				>
					{#if linkedLabel}
						<hx-strong><LinkifiedText text={option.label} /></hx-strong>
						{@render badge(number === recommended)}
					{/if}
					{@render choiceButton(number, option, linkedLabel, Boolean(linkedEffect))}
					{#if linkedEffect && option.effect}
						<hx-span class="hh-choice-effect"><LinkifiedText text={option.effect} /></hx-span>
					{/if}
				</hx-div>
			{:else}
				{@render choiceButton(number, option, false, false)}
			{/if}
		{/each}

		{@render children?.()}
	</hx-div>
{:else}
	<hx-p data-part="ChoiceList" role="status">Answer choices unavailable.</hx-p>
{/if}

{#snippet badge(recommended?: boolean)}
	{#if recommended}<hx-span class="hh-choice-badge">Recommended</hx-span>{/if}
{/snippet}

{#snippet choiceButton(
	number: number,
	option: HomeChoice['option'],
	linkedLabel: boolean,
	linkedEffect: boolean
)}
	<hx-button
		type="button"
		class={linkedLabel || linkedEffect ? 'po-action hh-linked-pick' : 'hh-choice'}
		data-chosen={(!linkedLabel && !linkedEffect && busy && number === selected) || undefined}
		data-recommended={(!linkedLabel && !linkedEffect && number === recommended) || undefined}
		disabled={busy}
		aria-haspopup={opensDialog ? 'dialog' : undefined}
		aria-label={linkedLabel ? `Choose ${option.label}` : undefined}
		onclick={(event) => {
			if (!busy) onpick(number, event.currentTarget);
		}}
	>
		{#if linkedLabel}Choose{:else}
			<hx-strong title={compact ? option.label : undefined}>{option.label}</hx-strong>
			{@render badge(number === recommended)}
		{/if}
		{#if !compact && !linkedEffect && option.effect}
			<hx-span class="hh-choice-effect">{option.effect}</hx-span>
		{/if}
	</hx-button>
{/snippet}
