import type { Snippet } from 'svelte';

/** One primary shell destination; hrefs are the plain HubPagesShell-2 routes. */
export interface HubShellNavItem {
	id:
		| 'home'
		| 'tasks'
		| 'needs-you'
		| 'reminders'
		| 'agents'
		| 'projects'
		| 'scheduled'
		| 'plans'
		| 'settings'
		| 'vault';
	href: string;
	label: string;
	/** Inner SVG markup for the destination icon. */
	icon: string;
}

/**
 * Shell props. `pathname` alone picks the active destination when set;
 * when it is omitted the shell falls back to the current SvelteKit route
 * if one is available, and otherwise activates no destination.
 */
export interface HubPagesShellProps {
	children?: Snippet;
	feedbackAction?: Snippet;
	pathname?: string;
	workScope?: () => void;
	personalScope?: () => void;
	account?: () => void;
	chiefOfStaff?: () => void;
	morePhone?: () => void;
	accountIdentityNameAvatar?: string;
	activeScopeWorkPersonal?: string;
	sampleMode?: boolean;
	sampleNotice?: string | null;
	onDismissNotice?: () => void;
}
