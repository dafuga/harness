import type { Snippet } from 'svelte';

export type PageHeaderVariant =
	| 'panel'
	| 'dialog'
	| 'page'
	| 'title'
	| 'toolbar'
	| 'takeover'
	| 'docked'
	| 'notification-settings'
	| 'vault-approval'
	| 'heading'
	| 'agents-dialog'
	| 'plans-page'
	| 'plan-detail';

export interface PageHeaderProps {
	title: string;
	subtitle?: string;
	actions?: Snippet;
	leading?: Snippet;
	variant?: PageHeaderVariant;
	closeLabel?: string;
	primaryLabel?: string;
}
