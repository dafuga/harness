// @harness-uid u_7vsfhelzdx
import { tooltipPlace } from '../../shared-primitives/status/tooltipPlace';

type ShowNavHint = (control: HTMLElement | null) => void;

function navControl(target: EventTarget | null): HTMLElement | null {
	return target instanceof Element ? target.closest<HTMLElement>('.hs-nav-item[aria-label]') : null;
}

/** Reveal the shared navigation labels through hover, keyboard focus or a touch hold. */
export function attachHubNavHints(shell: HTMLElement, showHint: ShowNavHint) {
	const listeners = new AbortController();
	const { signal } = listeners;
	let leaveTimer: ReturnType<typeof setTimeout>;
	let pinned = false;
	const cancelLeave = () => clearTimeout(leaveTimer);
	const show = (control: HTMLElement | null, touch = false) => {
		cancelLeave();
		pinned = touch;
		showHint(control);
	};
	const leave = () => {
		cancelLeave();
		leaveTimer = setTimeout(() => show(null), 150);
	};
	const hover = (event: PointerEvent) => {
		if (pinned || event.pointerType === 'touch') return;
		if (event.target instanceof Element && event.target.closest('[data-hs-nav-hint]'))
			cancelLeave();
		const control = navControl(event.target);
		if (control) show(control);
	};
	const depart = (event: PointerEvent) => {
		if (pinned || event.pointerType === 'touch') return;
		const control = navControl(event.target);
		if (
			control &&
			(control === navControl(event.relatedTarget) || control.matches(':focus-visible'))
		)
			return;
		leave();
	};
	shell.addEventListener('pointerover', hover, { signal });
	shell.addEventListener('pointerout', depart, { signal });
	const showFocused = (control: HTMLElement | null) => {
		if (!pinned) show(control);
	};
	attachKeyboardHints(shell, showFocused, () => show(null), signal);
	const cancelHold = attachTouchHold(shell, (control) => show(control, Boolean(control)), signal);
	return {
		destroy() {
			listeners.abort();
			cancelHold();
			cancelLeave();
		}
	};
}

function attachKeyboardHints(
	shell: HTMLElement,
	show: ShowNavHint,
	close: () => void,
	signal: AbortSignal
) {
	const focus = (event: FocusEvent) => {
		const control = navControl(event.target);
		if (control?.matches(':focus-visible')) show(control);
	};
	const blur = (event: FocusEvent) => {
		if (navControl(event.target)) show(null);
	};
	const dismiss = (event: KeyboardEvent) => {
		if (event.key === 'Escape') close();
	};
	shell.addEventListener('focusin', focus, { signal });
	shell.addEventListener('focusout', blur, { signal });
	window.addEventListener('keydown', dismiss, { signal });
}

function attachTouchHold(shell: HTMLElement, show: ShowNavHint, signal: AbortSignal) {
	let hold: ReturnType<typeof setTimeout>;
	let held: HTMLElement | null = null;
	let origin: { x: number; y: number; id: number } | null = null;
	const cancel = () => {
		clearTimeout(hold);
		origin = null;
	};
	const down = (event: PointerEvent) => {
		cancel();
		held = null;
		show(null);
		const control = navControl(event.target);
		if (event.pointerType !== 'touch' || !event.isPrimary || !shell.contains(control)) return;
		origin = { x: event.clientX, y: event.clientY, id: event.pointerId };
		hold = setTimeout(() => {
			held = control;
			show(control);
		}, 500);
	};
	const move = (event: PointerEvent) => {
		if (!origin || origin.id !== event.pointerId) return;
		if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <= 8) return;
		cancel();
		show(null);
	};
	const click = (event: MouseEvent) => {
		if (!held || event.detail === 0 || navControl(event.target) !== held) return;
		event.preventDefault();
		event.stopPropagation();
		held = null;
	};
	const contextMenu = (event: MouseEvent) => {
		if (navControl(event.target) && (origin || held)) event.preventDefault();
	};
	window.addEventListener('pointerdown', down, { capture: true, signal });
	window.addEventListener('pointermove', move, { signal });
	window.addEventListener('pointerup', cancel, { signal });
	window.addEventListener('pointercancel', cancel, { signal });
	shell.addEventListener('click', click, { capture: true, signal });
	shell.addEventListener('contextmenu', contextMenu, { signal });
	return cancel;
}

/** Use the space beside the rail or the standard viewport-aware placement above a phone tab. */
export function positionHubNavHint(control: HTMLElement, tip: HTMLElement): () => void {
	const place = () => {
		const mark = control.getBoundingClientRect();
		const size = tip.getBoundingClientRect();
		const rail = Boolean(control.closest('.hs-sidebar'));
		const dock = control.closest('.hs-tabbar')
			? document.querySelector('.hh-home .hd-bar')?.getBoundingClientRect()
			: undefined;
		const height = dock?.height ? Math.min(dock.top, window.innerHeight) : window.innerHeight;
		const anchorTop = Math.min(mark.top, height);
		const anchor = {
			left: mark.left,
			width: mark.width,
			top: anchorTop,
			height: Math.min(mark.height, height - anchorTop)
		};
		const { left, top } = tooltipPlace(anchor, size, {
			width: document.documentElement.clientWidth,
			height
		});
		tip.style.left = rail ? `calc(${mark.right}px + var(--hx-space-8))` : `${left}px`;
		tip.style.top = rail ? `${mark.top + (mark.height - size.height) / 2}px` : `${top}px`;
		tip.style.visibility = mark.width && mark.height ? 'visible' : 'hidden';
	};
	const listeners = new AbortController();
	const { signal } = listeners;
	window.addEventListener('scroll', place, { capture: true, signal });
	window.addEventListener('resize', place, { signal });
	place();
	return () => listeners.abort();
}
