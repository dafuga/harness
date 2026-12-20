<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_v7cjp2ngw4 -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-calendar.css';
	import Modal from '$reports/components/Modal.svelte';
	import { defaultNewReminderArea } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import type {
		HubCalendarArea,
		HubScope,
		NewReminderInput
	} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';

	import { untrack } from 'svelte';
	let {
		initial,
		scope,
		date,
		onSubmit,
		onClose
	}: {
		initial?: NewReminderInput;
		scope: HubScope;
		/** The Lisbon date the reminder starts on: the selected day. */
		date: string;
		onSubmit?: (input: NewReminderInput) => Promise<void>;
		onClose: () => void;
	} = $props();

	let title = $state(untrack(() => initial?.title ?? ''));
	let time = $state(untrack(() => initial?.time ?? ''));
	let pickedArea = $state<HubCalendarArea | null>(null);
	let pickedDate = $state<string | null>(null);
	let busy = $state(false);
	let error = $state('');

	/** Scoped views start in their own area; Both has no default and must ask. */
	let area = $derived(pickedArea ?? defaultNewReminderArea(scope));
	let when = $derived(pickedDate ?? date);
	let canSave = $derived(
		Boolean(onSubmit) &&
			title.trim().length > 0 &&
			title.length <= 300 &&
			area !== null &&
			/^\d{4}-\d{2}-\d{2}$/.test(when)
	);

	async function save(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!canSave || area === null || busy) return;
		busy = true;
		error = '';
		try {
			await onSubmit?.({ title: title.trim(), area, date: when, time: time === '' ? null : time });
			onClose();
		} catch {
			error = 'Reminder not confirmed. Check the date and time, then try again.';
		} finally {
			busy = false;
		}
	}
</script>

<Modal isOpen title={initial ? 'Edit reminder' : 'New reminder'} variant="section" {onClose}>
	<hx-form class="hc-new-form" onsubmit={save} data-harness-component="new-reminder">
		<hx-label class="hc-field">
			<hx-span class="hc-label">Reminder</hx-span>
			<hx-input
				class="hc-input"
				type="text"
				maxlength="300"
				bind:value={title}
				required
				autocomplete="off"
			/>
		</hx-label>
		{#if scope === 'both'}
			<hx-div class="hc-area-picker" role="group" aria-label="Area">
				<hx-button
					class="hc-area-choice"
					type="button"
					aria-pressed={area === 'work'}
					onclick={() => (pickedArea = 'work')}>Work</hx-button
				>
				<hx-button
					class="hc-area-choice"
					type="button"
					aria-pressed={area === 'personal'}
					onclick={() => (pickedArea = 'personal')}>Personal</hx-button
				>
			</hx-div>
		{:else}
			<hx-p class="hc-area-fixed">{scope === 'work' ? 'Work' : 'Personal'}</hx-p>
		{/if}
		<hx-div class="hc-when">
			<hx-label class="hc-field">
				<hx-span class="hc-label">Date</hx-span>
				<hx-input
					class="hc-input"
					type="date"
					value={when}
					onchange={(e: Event) => (pickedDate = (e.currentTarget as HTMLInputElement).value)}
				/>
			</hx-label>
			<hx-label class="hc-field">
				<hx-span class="hc-label">Lisbon time (optional)</hx-span>
				<hx-input class="hc-input" type="time" bind:value={time} />
			</hx-label>
		</hx-div>
		{#if error}<hx-p class="hc-error" role="alert">{error}</hx-p>{/if}
		<hx-div class="hc-form-actions">
			<hx-button class="hc-secondary" type="button" onclick={onClose}>Cancel</hx-button>
			<hx-button class="hc-primary" type="submit" disabled={!canSave || busy}
				>{initial ? 'Save changes' : 'Add reminder'}</hx-button
			>
		</hx-div>
	</hx-form>
</Modal>

<style>
	:global(.viewer-dialog:has(.hc-new-form)) {
		color-scheme: dark;
		--hx-color-surface: #212121;
		--hx-color-border: #31312e;
		--hx-color-background: #191919;
		--hx-color-text: #f5f4f1;
		--hx-color-text-supporting: #cfcdc7;
		--hx-color-border-strong: #5c5b55;
		--hx-color-primary: #f3c33b;
		--hx-color-primary-wash: #f3c33b24;
		--hx-color-primary-contrast: #191919;
		background: #212121;
		color: var(--hx-color-text);
	}
	:global([data-theme='light'] .viewer-dialog:has(.hc-new-form)) {
		color-scheme: light;
		--hx-color-surface: #f1f0ed;
		--hx-color-border: #dedcd6;
		--hx-color-background: #fbfaf8;
		--hx-color-text: #191919;
		--hx-color-text-supporting: #45443f;
		--hx-color-border-strong: #8d8b84;
		background: #f1f0ed;
	}
	.hc-new-form :global(button) {
		cursor: pointer;
		border-radius: 24px;
	}
	.hc-new-form :global(.hc-secondary),
	.hc-new-form :global(.hc-area-choice[aria-pressed='false']) {
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hc-new-form :global(.hc-area-choice) {
		color: var(--hx-color-text);
	}
	.hc-new-form :global(.hc-primary) {
		border: 0;
	}
	.hc-new-form :global(input) {
		font-size: 16px;
		width: 100%;
		box-sizing: border-box;
	}
	.hc-new-form :global(.hc-field) {
		min-width: 0;
	}
	@media (min-width: 761px) {
		:global(dialog.viewer-dialog.hh-dialog:has(.hc-new-form)) {
			width: min(520px, calc(100% - 40px));
			margin: auto;
		}
	}
</style>
