import type { Snippet } from 'svelte';

export type ContainerBrowserState = 'waiting' | 'opening' | 'live' | 'takeover' | 'done' | 'denied';

export interface ContainerBrowserViewProps {
	title?: string;
	subtitle?: string;
	state?: ContainerBrowserState | string;
	url?: string;
	canBack?: boolean;
	canForward?: boolean;
	disabled?: boolean;
	/** The page as the agent sees it. */
	children?: Snippet;
	onBack?: () => void;
	onForward?: () => void;
	onReload?: () => void;
	onTakeOver?: () => void;
	onHandBack?: () => void;
	onStop?: () => void;
	onRestart?: () => void;
}
