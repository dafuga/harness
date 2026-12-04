import type { Snippet } from 'svelte';

export type DialogFrameVariant =
	| 'notification-settings'
	| 'vault-approval'
	| 'hubNewReminderDialog'
	| 'takeover'
	| 'hubBrowserViewerDialog'
	| 'newDeviceAccessDialog'
	| 'hubAgentsDialog'
	| 'hubInviteDialog'
	| 'hubTaskDetailPage'
	| 'hubScheduledPage'
	| 'hubPlansPage'
	| 'hubPlanDetailDialog'
	| 'hubPlansDialog';

export type DialogFrameProps = {
	title: string;
	subtitle?: string;
	actions?: Snippet;
	summary?: string;
	scheduleLabel?: string;
	closeLabel?: string;
	primaryLabel?: string;
	variant?: DialogFrameVariant;
	children?: Snippet;
};
