// @harness-uid u_laftdpmrbz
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
	| 'plans-dialog'
	| 'plan-detail'
	| 'computer-detail'
	| 'new-project-dialog'
	| 'confirm-answer-dialog'
	| 'other-answer-dialog'
	| 'view-spec-dialog'
	| 'work-dialog'
	| 'vault-add-login'
	| 'vault-import'
	| 'account-menu-dialog'
	| 'phone-connection-dialog'
	| 'game-settings-page'
	| 'filter-dialog'
	| 'tracker-inbox-detail-dialog'
	| 'thread-page'
	| 'deploy-dialog'
	| 'model-picker-dialog'
	| 'vault-backup-dialog';

export interface PageHeaderProps {
	title: string;
	subtitle?: string;
	overline?: string;
	status?: string;
	project?: string;
	issueId?: string;
	actions?: Snippet;
	leading?: Snippet;
	variant?: PageHeaderVariant;
	closeLabel?: string;
	primaryLabel?: string;
	onClose?: () => void;
}
