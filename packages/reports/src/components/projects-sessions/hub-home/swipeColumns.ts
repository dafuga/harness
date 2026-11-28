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

/** Svelte action: report each finished single-finger touch or pen gesture on the node. */
export function swipeColumns(node: HTMLElement, options: SwipeColumnsOptions): SwipeColumnsAction {
	const restoreTouchAction = node.style.touchAction;
	let current = options;
	let tracked: ReturnType<typeof startTracking> | null = null;

	function onPointerDown(event: Event): void {
		const pointer = event as PointerEvent;
		if (!isOn(current) || pointer.pointerType === 'mouse') {
			return;
		}
		const second = tracked !== null || !pointer.isPrimary;
		tracked = second ? null : startTracking(pointer, clockOf(current));
	}

	function onPointerUp(event: Event): void {
		const pointer = event as PointerEvent;
		const start = tracked;
		if (start === null || start.id !== pointer.pointerId) {
			return;
		}
		tracked = null;
		current.onswipe({
			dx: pointer.clientX - start.x,
			dy: pointer.clientY - start.y,
			ms: clockOf(current) - start.at
		});
	}

	function onPointerCancel(event: Event): void {
		tracked = tracked?.id === (event as PointerEvent).pointerId ? null : tracked;
	}

	const listeners = [
		{ type: 'pointerdown', listener: onPointerDown },
		{ type: 'pointerup', listener: onPointerUp },
		{ type: 'pointercancel', listener: onPointerCancel }
	];
	for (const { type, listener } of listeners) {
		node.addEventListener(type, listener);
	}
	paintTouchAction(node, current, restoreTouchAction);

	return {
		update(next: SwipeColumnsOptions): void {
			current = next;
			tracked = isOn(current) ? tracked : null;
			paintTouchAction(node, current, restoreTouchAction);
		},
		destroy(): void {
			for (const { type, listener } of listeners) {
				node.removeEventListener(type, listener);
			}
			tracked = null;
			node.style.touchAction = restoreTouchAction;
		}
	};
}
