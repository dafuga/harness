import type { DetailPanelState, DetailPanelStateInput } from './DetailPanel.types';

export const DEFAULT_DETAIL_PANEL_EMPTY_MESSAGE = 'Details unavailable.';

/** Resolves heading, navigation buttons, and explicit unavailable copy for DetailPanel. */
export function resolveDetailPanelState(input: DetailPanelStateInput): DetailPanelState {
	const fallback = input.emptyMessage?.trim() || DEFAULT_DETAIL_PANEL_EMPTY_MESSAGE;
	const unavailableMessage = resolveUnavailableMessage(
		input.unavailable,
		input.hasContent,
		fallback
	);
	const heading = input.title?.trim() || 'Details';

	return {
		heading,
		showBackButton: input.showBack ?? input.hasBackHandler,
		showCloseButton: input.hasCloseHandler,
		unavailableMessage
	};
}

function resolveUnavailableMessage(
	unavailable: string | boolean | undefined,
	hasContent: boolean,
	fallback: string
): string | null {
	if (typeof unavailable === 'string') return unavailable.trim() || fallback;
	if (unavailable === true || !hasContent) return fallback;
	return null;
}

/** Captures the active trigger element to restore focus to when DetailPanel closes. */
export function capturePanelFocusTrigger(explicit?: HTMLElement | null): HTMLElement | null {
	if (explicit) return explicit;
	if (typeof document === 'undefined') return null;
	return document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

/** Restores keyboard focus to a previously captured trigger when it is still in the document. */
export function restorePanelFocus(target: HTMLElement | null | undefined): boolean {
	if (!target || !target.isConnected) return false;
	target.focus();
	return true;
}

/** Moves focus into the panel surface if focus is not already inside it. */
export function focusPanelSurface(
	panel: HTMLElement | undefined,
	activeElement: Element | null = typeof document !== 'undefined' ? document.activeElement : null
): void {
	if (!panel) return;
	if (!activeElement || !panel.contains(activeElement)) panel.focus();
}

/** Chooses the Escape key handler, preferring Close over Back. */
export function resolveEscapeAction(
	onClose?: () => void,
	onBack?: () => void
): (() => void) | undefined {
	return onClose ?? onBack;
}

/** Handles Escape key dismissal for DetailPanel and returns true when handled. */
export function handlePanelEscape(
	event: KeyboardEvent,
	onClose?: () => void,
	onBack?: () => void
): boolean {
	if (event.key !== 'Escape') return false;
	const escapeAction = resolveEscapeAction(onClose, onBack);
	if (!escapeAction) return false;
	event.preventDefault();
	event.stopPropagation();
	escapeAction();
	return true;
}

/** Tracks focus entry and restoration across open, close, back, and unmount transitions. */
export function createPanelFocusController() {
	let trigger: HTMLElement | null = null;
	let active = false;

	return {
		sync(open: boolean, panel: HTMLElement | undefined, explicit?: HTMLElement | null) {
			if (open && !active) {
				active = true;
				trigger = capturePanelFocusTrigger(explicit);
				focusPanelSurface(panel);
			} else if (!open && active) {
				active = false;
				this.release(explicit);
			}
		},
		release(explicit?: HTMLElement | null) {
			const target = explicit ?? trigger;
			trigger = null;
			active = false;
			return restorePanelFocus(target);
		},
		cleanup(explicit?: HTMLElement | null) {
			if (!active) return false;
			return this.release(explicit);
		}
	};
}
