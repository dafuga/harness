// @harness-uid u_qluzdorfdk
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
	| 'hubPlansDialog'
	| 'hubComputerDetailDialog'
	| 'hubNewProjectDialog'
	| 'hubViewSpecDialog'
	| 'hubWorkDialog'
	| 'vaultAddLoginDialog'
	| 'vaultImportDialog'
	| 'hubAccountMenuDialog';

export type DialogFrameProps = {
	title: string;
	subtitle?: string;
	status?: string;
	actions?: Snippet;
	summary?: string;
	scheduleLabel?: string;
	closeLabel?: string;
	primaryLabel?: string;
	variant?: DialogFrameVariant;
	children?: Snippet;
};
