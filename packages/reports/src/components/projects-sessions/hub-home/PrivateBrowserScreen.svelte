<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type {
		RemoteBrowserField,
		RemoteBrowserFrame,
		RemoteBrowserInput
	} from '../../../../../remote/src/index';
	import { keyInput, pointInput, wheelInput } from './PrivateBrowserScreen';

	let {
		frame,
		title,
		active,
		field,
		hidden = false,
		stopping = false,
		onInput
	}: {
		frame?: RemoteBrowserFrame;
		title: string;
		/** This person has control. Nothing is captured or sent otherwise. */
		active: boolean;
		/** Where the cursor is. It stays in view when a phone keyboard takes half the screen. */
		field?: RemoteBrowserField;
		/** Someone left this page. It is shown only to a person who takes control. */
		hidden?: boolean;
		stopping?: boolean;
		onInput: (event: RemoteBrowserInput) => void;
	} = $props();

	let picture = $state<HTMLElement>();
	let touch: { x: number; y: number; moved: boolean } | undefined;

	function send(event: RemoteBrowserInput | null) {
		if (active && event) onInput(event);
	}
	function tap(event: MouseEvent) {
		if (!active || !picture || touch?.moved) return;
		// Measured first: a keyboard that closes moves everything on the screen.
		const input = pointInput(event, picture.getBoundingClientRect());
		if (!touch) picture.focus({ preventScroll: true });
		touch = undefined;
		send(input);
	}
	function press(event: KeyboardEvent) {
		// Shift and Escape together leave the page, so a keyboard is never trapped in it.
		if (event.key === 'Escape' && event.shiftKey) {
			// Not handled here, it would also close the dialog around the viewer, and with it give control back.
			event.preventDefault();
			return picture?.blur();
		}
		const input = active ? keyInput(event) : null;
		if (!input) return;
		event.preventDefault();
		event.stopPropagation();
		send(input);
	}
	function paste(event: ClipboardEvent) {
		if (!active) return;
		event.preventDefault();
		event.stopPropagation();
		const text = event.clipboardData?.getData('text/plain').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
		if (text) send({ type: 'text', text: text.slice(0, 512) });
	}
	function drag(event: TouchEvent) {
		const [point] = event.touches;
		if (!active || !picture || !point || !touch) return;
		const { x, y } = touch;
		if (!touch.moved && Math.hypot(point.clientX - x, point.clientY - y) < 8) return;
		event.preventDefault();
		touch = { x: point.clientX, y: point.clientY, moved: true };
		const by = { deltaX: x - point.clientX, deltaY: y - point.clientY };
		send(wheelInput({ clientX: x, clientY: y, ...by }, picture.getBoundingClientRect()));
	}
	$effect(() => {
		const page = picture?.parentElement;
		if (!page || !picture || !active || !field) return;
		const { top, bottom } = field;
		const reveal = () => {
			const middle = ((top + bottom) / 2) * (picture?.clientHeight ?? 0);
			page.scrollTop = middle - page.clientHeight / 2;
		};
		const resized = new ResizeObserver(reveal);
		resized.observe(page);
		reveal();
		return () => resized.disconnect();
	});
	/** Added by hand: these two must be able to stop the page around them from moving. */
	$effect(() => {
		const target = picture;
		if (!target || !active) return;
		const wheel = (event: WheelEvent) => {
			event.preventDefault();
			send(wheelInput(event, target.getBoundingClientRect()));
		};
		target.addEventListener('wheel', wheel, { passive: false });
		target.addEventListener('touchmove', drag, { passive: false });
		return () => {
			target.removeEventListener('wheel', wheel);
			target.removeEventListener('touchmove', drag);
		};
	});
</script>

<hx-div class="pb-page" class:pb-mine={active} data-part="PrivateBrowserScreen">
	{#if frame}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<hx-div
			bind:this={picture}
			class="pb-picture"
			role={active ? 'application' : 'img'}
			aria-label={active ? `${title}. You have control. Shift and Escape leave the page.` : `${title}, live picture`}
			tabindex={active ? 0 : undefined}
			style:aspect-ratio={`${frame.width} / ${frame.height}`}
			style:--pb-shape={frame.width / frame.height}
			onmousedown={(event: MouseEvent) => {
				// A finger leaves the text row its cursor, so the keyboard stays open.
				if (touch) event.preventDefault();
			}}
			onclick={tap}
			onkeydown={press}
			onpaste={paste}
			ontouchend={() => {
				if (touch?.moved) touch = undefined;
			}}
			ontouchstart={(event: TouchEvent) => {
				const [point] = event.touches;
				touch = point && { x: point.clientX, y: point.clientY, moved: false };
			}}
		>
			<hx-img src={`data:image/jpeg;base64,${frame.data}`} alt="" draggable="false" />
		</hx-div>
	{:else if hidden}
		<hx-p class="pb-wait" role="status">The page is shown when you take control.</hx-p>
	{:else}
		<hx-p class="pb-wait" role="status">Waiting for the first picture…</hx-p>
	{/if}
	{#if stopping}<hx-div class="pb-dim" role="status"><hx-span class="pb-spin" aria-hidden="true"></hx-span>Waiting for the agent to stop…</hx-div>{/if}
</hx-div>
