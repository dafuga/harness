import type { Snippet } from 'svelte';

export type DetailPanelKind =
	| 'task'
	| 'plan'
	| 'agent'
	| 'request'
	| 'part'
	| 'reminder'
	| 'computer'
	| 'reply';

export interface DetailPanelProps {
	/** Controls whether the panel is rendered. Defaults to true. */
	open?: boolean;
	/** Where the panel comes from. Defaults to the side. */
	from?: 'side' | 'bottom';
	/** Primary title shown in the panel header. */
	title?: string;
	/** Optional muted context line shown below the title. */
	subtitle?: string;
	/** Optional domain kind opened in the panel. */
	kind?: DetailPanelKind;
	/** Shows the Back button in the header. Defaults to true when onBack is provided. */
	showBack?: boolean;
	/** Accessible label for the Back button. Defaults to "Back". */
	backLabel?: string;
	/** Accessible label for the Close button. Defaults to "Close". */
	closeLabel?: string;
	/** Explicit unavailable state message or flag; never falls back to sample work. */
	unavailable?: string | boolean;
	/** Fallback message when no content is provided or unavailable is true. */
	emptyMessage?: string;
	/** Element to restore keyboard focus to when the panel closes or navigates back. */
	returnFocusTo?: HTMLElement | null;
	/** Optional host class name added to the panel container. */
	className?: string;
	/** Optional buttons rendered at the top in the header bar. */
	actions?: Snippet;
	/** Main detail body content. */
	children?: Snippet;
	/** Optional footer content anchored at the bottom of the panel. */
	footer?: Snippet;
	/** Called when the Back action is triggered. */
	onBack?: () => void;
	/** Called when the Close action or Escape key is triggered. */
	onClose?: () => void;
}

export interface DetailPanelStateInput {
	title?: string;
	hasContent: boolean;
	unavailable?: string | boolean;
	emptyMessage?: string;
	showBack?: boolean;
	hasBackHandler: boolean;
	hasCloseHandler: boolean;
}

export interface DetailPanelState {
	heading: string;
	showBackButton: boolean;
	showCloseButton: boolean;
	unavailableMessage: string | null;
}
