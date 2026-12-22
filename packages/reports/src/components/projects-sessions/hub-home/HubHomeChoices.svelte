<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_hh0ch01c3s -->
<!-- @harness-uid u_qoahc5zxzf -->
<script lang="ts">
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import { tick, type Snippet } from 'svelte';
	import Modal from '$reports/components/shared-primitives/Modal.svelte';
	import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import OtherAnswerModal from '$reports/components/explorer-ui/explorer-kit/OtherAnswerModal.svelte';
	import { orderedChoices } from './hubHomeChoices';

	let {
		agent,
		busy = false,
		selected,
		onpick,
		onother,
		present
	}: {
		agent: Pick<HomeAgent, 'options' | 'confirm' | 'question'>;
		busy?: boolean;
		/** Option whose answer is being sent or has been acknowledged. */
		selected?: number;
		/** Called with the option's 1-based number and whether the confirm step was done. */
		onpick: (number: number, confirmed: boolean) => void;
		/** Called with the answer written in the Other modal and whether its confirm step was done. */
		onother: (text: string, confirmed: boolean) => void;
		/** When supplied, show compact chips and present their dialogs outside the list. */
		present?: (content: Snippet | null) => void;
	} = $props();
	let writing = $state(false);

	const choices = $derived(orderedChoices(agent));
	let pending = $state<number | null>(null);
	const pendingChoice = $derived(choices.find((entry) => entry.number === pending) ?? null);

	$effect(() => {
		if (pending !== null && !pendingChoice) pending = null;
	});

	let opener: HTMLElement | null = null;

	function openDetail(content: Snippet, trigger: HTMLElement) {
		opener = trigger;
		present?.(content);
	}

	function closeDetail() {
		const wrote = writing;
		pending = null;
		writing = false;
		if (!present) {
			const target = wrote ? opener : null;
			if (target) void tick().then(() => target.focus());
			return;
		}
		present(null);
		const target = opener;
		opener = null;
		void tick().then(() => target?.focus());
	}

	/** A confirm step shown among the choices gives focus back to the choice it was about. */
	function cancel() {
		const target = present ? null : opener;
		closeDetail();
		void tick().then(() => target?.focus());
	}

	function tap(number: number, trigger: HTMLElement) {
		if (busy || !choices.some((entry) => entry.number === number)) return;
		if (!present) opener = trigger;
		if (!agent.confirm) {
			onpick(number, false);
			return;
		}
		pending = number;
		if (present) openDetail(confirmDialog, trigger);
	}

	function confirm() {
		if (busy || pending === null || !pendingChoice) return;
		const number = pending;
		closeDetail();
		onpick(number, true);
	}
</script>

<ChoiceList
	{choices}
	{selected}
	{busy}
	compact={Boolean(present)}
	opensDialog={Boolean(present && agent.confirm)}
	onpick={tap}
>
	<hx-button
		type="button"
		class="hh-choice hh-choice-other"
		aria-haspopup="dialog"
		disabled={busy}
		onclick={(event) => {
			if (busy) return;
			if (present) openDetail(otherDialog, event.currentTarget);
			else {
				opener = event.currentTarget;
				writing = true;
			}
		}}
	>
		<hx-strong>Other…</hx-strong>
		{#if !present}<hx-span class="hh-choice-effect">Write a different answer.</hx-span>{/if}
	</hx-button>
	{#if writing}{@render otherDialog()}{/if}
	{#if !present}{@render confirmation()}{/if}
</ChoiceList>

{#snippet otherDialog()}
	<OtherAnswerModal
		question={agent.question ?? ''}
		maxlength={2000}
		confirm={agent.confirm}
		{busy}
		onsend={(text, confirmed) => {
			if (!busy) onother(text, confirmed);
		}}
		onclose={closeDetail}
	/>
{/snippet}

{#snippet confirmDialog()}
	<Modal isOpen title="Confirm answer" variant="text" onClose={closeDetail}>
		{@render confirmation()}
	</Modal>
{/snippet}

{#snippet confirmation()}
	{#if pendingChoice && agent.confirm}
		<hx-div
			class="hh-choice-confirm"
			role="group"
			aria-label={`Confirm this ${agent.confirm} answer`}
		>
			<hx-p>
				This is a <hx-strong>{agent.confirm}</hx-strong> decision. Answer
				<hx-strong><LinkifiedText text={pendingChoice.option.label} /></hx-strong>?
			</hx-p>
			{#if present && pendingChoice.option.effect}<hx-p
					><LinkifiedText text={pendingChoice.option.effect} /></hx-p
				>{/if}
			<hx-div class="hh-quick-replies">
				<hx-button type="button" class="po-action hh-primary" disabled={busy} onclick={confirm}
					>Confirm answer</hx-button
				>
				<hx-button type="button" class="po-action" onclick={cancel}>Cancel</hx-button>
			</hx-div>
		</hx-div>
	{/if}
{/snippet}
