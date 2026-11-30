<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_cxmkpkhqnl -->
<script lang="ts" module>
	import { lisbonParts, todayIso } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import { computeReminderAt } from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type {
		HubListDue,
		HubListReminderPreset
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

	export interface DueForm {
		date: string;
		time: string;
		reminder: HubListReminderPreset;
		showOnHome: boolean;
	}

	export const REMINDER_CHOICES: readonly { preset: HubListReminderPreset; label: string }[] = [
		{ preset: 'evening-before', label: 'The evening before' },
		{ preset: 'at-due', label: 'At the due time' },
		{ preset: 'none', label: 'No reminder' }
	];

	const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
	const TIME_PATTERN = /^\d{2}:\d{2}$/;
	const DEFAULT_TIME = '09:00';

	/** The absolute instant of a Lisbon wall-clock date and time (YYYY-MM-DD, HH:MM). */
	export function lisbonWallToIso(date: string, time: string): string {
		const wallMs = Date.parse(`${date}T${time}:00Z`);
		let instant = wallMs;
		for (let pass = 0; pass < 2; pass += 1) {
			const seen = lisbonParts(instant);
			const shown = Date.parse(`${seen.iso}T${seen.time}:00Z`);
			instant = wallMs - (shown - instant);
		}
		return new Date(instant).toISOString();
	}

	/** The due value for a form, or null while the date or time is incomplete or invalid. */
	export function buildDue(
		date: string,
		time: string,
		reminder: HubListReminderPreset
	): HubListDue | null {
		if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(time)) return null;
		if (Number.isNaN(Date.parse(`${date}T${time}:00Z`))) return null;
		const dueAt = lisbonWallToIso(date, time);
		return { dueAt, reminder, reminderAt: computeReminderAt(dueAt, reminder) };
	}

	/** Starts the form from the list's current due date, or from today at 09:00 when there is none. */
	export function dueFormFrom(
		initialDue: HubListDue | null,
		showOnHome: boolean,
		nowMs: number = Date.now()
	): DueForm {
		if (!initialDue) {
			return { date: todayIso(nowMs), time: DEFAULT_TIME, reminder: 'none', showOnHome };
		}
		const seen = lisbonParts(Date.parse(initialDue.dueAt));
		return { date: seen.iso, time: seen.time, reminder: initialDue.reminder, showOnHome };
	}

	/** A short line for a due date in Lisbon time, such as "Sat 12 Dec, 09:00". */
	export function formatDueLabel(due: HubListDue): string {
		const formatter = new Intl.DateTimeFormat('en-GB', {
			timeZone: 'Europe/Lisbon',
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		});
		return formatter.format(new Date(due.dueAt));
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	let {
		open,
		listName,
		initialDue,
		showOnHome = false,
		showHomeToggle = false,
		onSave,
		onClose
	}: {
		open: boolean;
		listName: string;
		initialDue: HubListDue | null;
		showOnHome?: boolean;
		showHomeToggle?: boolean;
		onSave: (payload: { due: HubListDue | null; showOnHome?: boolean }) => Promise<void> | void;
		onClose: () => void;
	} = $props();

	let form = $state<DueForm>(untrack(() => dueFormFrom(initialDue, showOnHome)));
	let busy = $state(false);
	let failed = $state(false);
	let dialog = $state<HTMLDialogElement>();
	let due = $derived(buildDue(form.date, form.time, form.reminder));

	function reset() {
		form = dueFormFrom(initialDue, showOnHome);
		failed = false;
	}

	$effect(() => {
		const isOpen = open;
		if (!dialog) return;
		if (isOpen && !dialog.open) {
			untrack(reset);
			dialog.showModal();
		} else if (!isOpen && dialog.open) {
			dialog.close();
		}
	});

	function handleClose() {
		if (open) onClose();
	}

	async function commit(next: HubListDue | null) {
		busy = true;
		failed = false;
		try {
			await onSave({ due: next, ...(showHomeToggle ? { showOnHome: form.showOnHome } : {}) });
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (due && !busy) await commit(due);
	}
</script>

<hx-dialog
	bind:this={dialog}
	class="pl-dialog"
	aria-labelledby="pl-due-title"
	onclose={handleClose}
>
	{#if open}
		<hx-form class="pl-dialog-body" onsubmit={save}>
			<hx-div class="pl-dialog-head">
				<hx-h2 class="pl-dialog-title" id="pl-due-title">Date for {listName}</hx-h2>
				<hx-button type="button" class="pl-icon-btn" aria-label="Close" onclick={onClose}
					>&times;</hx-button
				>
			</hx-div>
			<hx-div class="pl-when">
				<hx-label class="pl-field">
					<hx-span class="pl-label">Date</hx-span>
					<hx-input type="date" bind:value={form.date} required />
				</hx-label>
				<hx-label class="pl-field">
					<hx-span class="pl-label">Time</hx-span>
					<hx-input type="time" bind:value={form.time} required />
				</hx-label>
			</hx-div>
			<hx-div class="pl-field">
				<hx-span class="pl-label" id="pl-reminder-label">Reminder</hx-span>
				<hx-div class="pl-segment" role="radiogroup" aria-labelledby="pl-reminder-label">
					{#each REMINDER_CHOICES as choice (choice.preset)}
						<hx-button
							type="button"
							role="radio"
							aria-checked={form.reminder === choice.preset}
							class="pl-option"
							onclick={() => (form.reminder = choice.preset)}>{choice.label}</hx-button
						>
					{/each}
				</hx-div>
			</hx-div>
			{#if showHomeToggle}
				<hx-div class="pl-row">
					<hx-span class="pl-label" id="pl-home-label">Show on Home</hx-span>
					<hx-button
						type="button"
						role="switch"
						class="pl-switch"
						aria-labelledby="pl-home-label"
						aria-checked={form.showOnHome}
						onclick={() => (form.showOnHome = !form.showOnHome)}
					></hx-button>
				</hx-div>
			{/if}
			{#if failed}
				<hx-p class="pl-error" role="alert">The date could not be saved. Try again.</hx-p>
			{/if}
			<hx-div class="pl-dialog-foot">
				{#if initialDue}
					<hx-button
						type="button"
						class="pl-btn pl-btn-danger"
						disabled={busy}
						onclick={() => commit(null)}>Remove the date</hx-button
					>
				{/if}
				<hx-button type="button" class="pl-btn" onclick={onClose}>Cancel</hx-button>
				<hx-button type="submit" class="pl-btn pl-btn-primary" disabled={!due || busy}
					>Save date</hx-button
				>
			</hx-div>
		</hx-form>
	{/if}
</hx-dialog>
