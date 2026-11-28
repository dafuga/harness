// @harness-uid u_2nx3v62rtk
import type { SwipeColumnsAction, SwipeColumnsOptions } from './swipeColumns.types';

function isOn(options: SwipeColumnsOptions): boolean {
	return options.enabled ?? true;
}

function clockOf(options: SwipeColumnsOptions): number {
	return (options.now ?? (() => performance.now()))();
}

function paintTouchAction(node: HTMLElement, options: SwipeColumnsOptions, restore: string): void {
	node.style.touchAction = isOn(options) ? 'pan-y' : restore;
}

function startTracking(pointer: PointerEvent, at: number) {
	return { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY, at };
}

function createState(node: HTMLElement, options: SwipeColumnsOptions) {
	return {
		node,
		restore: node.style.touchAction,
		current: options,
		tracked: null as ReturnType<typeof startTracking> | null
	};
}

function onPointerDown(state: ReturnType<typeof createState>, event: Event): void {
	const pointer = event as PointerEvent;
	if (!isOn(state.current) || pointer.pointerType === 'mouse') {
		return;
	}
	const second = state.tracked !== null || !pointer.isPrimary;
	state.tracked = second ? null : startTracking(pointer, clockOf(state.current));
}

function onPointerUp(state: ReturnType<typeof createState>, event: Event): void {
	const pointer = event as PointerEvent;
	const start = state.tracked;
	if (start === null || start.id !== pointer.pointerId) {
		return;
	}
	state.tracked = null;
	state.current.onswipe({
		dx: pointer.clientX - start.x,
		dy: pointer.clientY - start.y,
		ms: clockOf(state.current) - start.at
	});
}

function onPointerCancel(state: ReturnType<typeof createState>, event: Event): void {
	if (state.tracked?.id === (event as PointerEvent).pointerId) {
		state.tracked = null;
	}
}

function listenersFor(
	state: ReturnType<typeof createState>
): ReadonlyArray<readonly [string, (event: Event) => void]> {
	return [
		['pointerdown', (event) => onPointerDown(state, event)],
		['pointerup', (event) => onPointerUp(state, event)],
		['pointercancel', (event) => onPointerCancel(state, event)]
	];
}

function bindListeners(
	node: HTMLElement,
	listeners: ReadonlyArray<readonly [string, (event: Event) => void]>
): () => void {
	for (const [type, listener] of listeners) {
		node.addEventListener(type, listener);
	}
	return () => {
		for (const [type, listener] of listeners) {
			node.removeEventListener(type, listener);
		}
	};
}

function applyOptions(state: ReturnType<typeof createState>, next: SwipeColumnsOptions): void {
	state.current = next;
	state.tracked = isOn(next) ? state.tracked : null;
	paintTouchAction(state.node, next, state.restore);
}

function releaseAction(state: ReturnType<typeof createState>, unbind: () => void): void {
	unbind();
	state.tracked = null;
	state.node.style.touchAction = state.restore;
}

/** Svelte action: report each finished single-finger touch or pen gesture on the node. */
export function swipeColumns(node: HTMLElement, options: SwipeColumnsOptions): SwipeColumnsAction {
	const state = createState(node, options);
	const unbind = bindListeners(node, listenersFor(state));
	paintTouchAction(node, options, state.restore);
	return {
		update: (next: SwipeColumnsOptions) => applyOptions(state, next),
		destroy: () => releaseAction(state, unbind)
	};
}
