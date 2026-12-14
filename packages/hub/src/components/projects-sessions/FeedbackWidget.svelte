<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { choices, noteTop, picture, pointerPick } from './feedbackSelection';
	import type { Pick, Point } from './feedbackSelection';
	import type { Feedback, Sender } from './feedbackDelivery';
	import { watchPasswordFields } from './feedbackCapturePage';
	import './feedbackWidget.css';

	type Props = { send: Sender; mock?: boolean; sample?: boolean };
	let { send, mock = false, sample = false }: Props = $props();
	let active = $state(false),
		editing = $state(false),
		pending = $state(false);
	let pick = $state<Pick>(),
		start: Point | undefined,
		pointer: number | undefined;
	let note = $state(''),
		status = $state(''),
		preview = $state('');
	let width = $state(0),
		height = $state(0);
	let generation = 0,
		pickedWidth = 0,
		index = -1;
	let draft = $state<Feedback>();
	const focus = (selector: string) =>
		document.querySelector<HTMLElement>('.fb-widget ' + selector)?.focus();

	onMount(() => {
		const stop = watchPasswordFields(document);
		return () => {
			stop();
			generation++;
		};
	});

	function reset(open: boolean, message = '') {
		generation++;
		active = open;
		editing = pending = false;
		pick = start = pointer = draft = undefined;
		index = -1;
		preview = note = '';
		status = message;
		void tick().then(() => focus(open ? '.fb-cancel' : '.fb-trigger'));
	}

	function move(event: PointerEvent) {
		if (pointer !== undefined && event.pointerId !== pointer) return;
		pick = pointerPick({ x: event.clientX, y: event.clientY }, start);
	}

	function down(event: PointerEvent) {
		if (!event.isPrimary || event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		pointer = event.pointerId;
		start = { x: event.clientX, y: event.clientY };
		move(event);
	}

	function up(event: PointerEvent) {
		if (event.pointerId !== pointer) return;
		move(event);
		start = pointer = undefined;
		void select();
	}

	async function select() {
		if (!pick || editing) return;
		const token = ++generation;
		pickedWidth = width;
		editing = true;
		status = 'Preparing picture…';
		const result = picture(pick).catch(() => '');
		await tick();
		focus('textarea');
		const image = await result;
		if (token !== generation) return;
		preview = image;
		status = image ? '' : 'Picture unavailable. Pick again.';
	}

	async function submit() {
		if (!pick || !preview || !note.trim() || pending || sample) return;
		const token = generation;
		pending = true;
		status = 'Sending…';
		draft ??= {
			kind: 'feedback',
			id: crypto.randomUUID(),
			path: location.pathname,
			width: pickedWidth,
			target: pick.target,
			text: pick.text,
			note: note.trim(),
			picture: preview
		};
		try {
			await send(draft);
			if (token === generation) reset(true, mock ? 'MOCK · Sent' : 'Sent');
		} catch {
			if (token !== generation) return;
			pending = false;
			status = 'Delivery unconfirmed. Retry this note.';
			await tick();
			focus('.fb-send');
		}
	}

	function key(event: KeyboardEvent) {
		if (!active) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			reset(false);
		} else if (editing) {
			if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void submit();
			if (event.key === 'Tab') {
				event.preventDefault();
				const nodes = [
					...document.querySelectorAll<HTMLElement>('.fb-note :is(textarea,button):enabled')
				];
				const at = nodes.indexOf(document.activeElement as HTMLElement);
				nodes[(at + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
			}
		} else if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
			event.preventDefault();
			const options = choices();
			const backwards = event.shiftKey || ['ArrowLeft', 'ArrowUp'].includes(event.key);
			index = (index + (backwards ? -1 : 1) + options.length) % options.length;
			pick = options[index];
		} else if (pick && ['Enter', ' '].includes(event.key)) {
			event.preventDefault();
			void select();
		}
	}
</script>

<svelte:window onkeydown={key} bind:innerWidth={width} bind:innerHeight={height} />
<hx-div class="fb-widget">
	<hx-div data-feedback-ignore>
		{#if !active}
			<hx-button type="button" class="fb-trigger" onclick={() => reset(true)}>
				{mock ? 'MOCK · ' : ''}Feedback
			</hx-button>
		{:else}
			<hx-div
				class="fb-plane"
				role="application"
				aria-label="Pick an area"
				class:editing
				onpointerdown={editing ? undefined : down}
				onpointermove={editing ? undefined : move}
				onpointerup={editing ? undefined : up}
				onpointercancel={() => {
					start = pointer = undefined;
				}}
			>
			</hx-div>
			{#if pick}
				<hx-div
					class="fb-outline"
					style:left={pick.x + 'px'}
					style:top={pick.y + 'px'}
					style:width={pick.width + 'px'}
					style:height={pick.height + 'px'}
				></hx-div>
			{/if}
			{#if editing && pick}
				<hx-div
					class="fb-note"
					role="dialog"
					aria-label="Send feedback"
					aria-modal="true"
					style:left={Math.max(12, Math.min(pick.x, width - 340)) + 'px'}
					style:top={noteTop(pick, height) + 'px'}
				>
					<hx-strong>{mock ? 'MOCK · ' : ''}Feedback</hx-strong>
					{#if preview}<hx-img src={preview} alt="Selected area" />{/if}
					<hx-textarea
						aria-label="Note"
						placeholder="What would you change?"
						rows={3}
						maxlength={2000}
						readonly={!!draft || pending}
						value={note}
						oninput={(event: Event) => (note = (event.target as HTMLTextAreaElement).value)}
					></hx-textarea>
					<hx-span role="status">{sample ? 'Sample data · Sending is off' : status}</hx-span>
					<hx-div class="fb-actions">
						<hx-button type="button" onclick={() => reset(false)}>Cancel</hx-button>
						<hx-button
							type="button"
							class="fb-send"
							disabled={!preview || !note.trim() || pending || sample}
							onclick={submit}>{draft && !pending ? 'Retry' : 'Send'}</hx-button
						>
					</hx-div>
				</hx-div>
			{:else}
				<hx-div class="fb-tools">
					<hx-span role="status">{status || (mock ? 'MOCK · ' : '') + 'Pick or drag'}</hx-span>
					<hx-button type="button" class="fb-cancel" onclick={() => reset(false)}>Cancel</hx-button>
				</hx-div>
			{/if}
		{/if}
	</hx-div>
</hx-div>
