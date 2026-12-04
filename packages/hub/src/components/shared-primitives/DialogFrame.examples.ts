import { examples as headerExamples } from './PageHeader.svelte';

/** The default frame's example: the Scheduled tasks header. */
export const example = {
	title: 'Scheduled tasks',
	summary: '6 upcoming · 5 routines',
	scheduleLabel: 'Schedule',
	closeLabel: 'Close'
};

/** Data-only fixtures for frames whose body owns the title. */
const fixtures = {
	HubNotificationSettingsDialog: {
		title: 'Notifications',
		variant: 'notification-settings' as const
	},
	VaultRequestReviewDialog: {
		title: 'Review request',
		closeLabel: 'Close',
		variant: 'vault-approval' as const
	},
	HubNewReminderDialog: { title: '', variant: 'hubNewReminderDialog' as const },
	PrivateTakeoverDialog: {
		title: 'The agent needs you to enter a password',
		variant: 'takeover' as const
	},
	NewDeviceAccessDialog: { title: '', variant: 'newDeviceAccessDialog' as const },
	HubTaskDetailPage: { title: '', variant: 'hubTaskDetailPage' as const },
	HubScheduledPage: { title: '', variant: 'hubScheduledPage' as const }
};

/** Frame examples backed by the approved PageHeader examples, each under its frame variant. */
export const examples = {
	...fixtures,
	HubBrowserViewerDialog: {
		...headerExamples.HubBrowserViewerDialog,
		variant: 'hubBrowserViewerDialog' as const
	},
	HubAgentsDialog: { ...headerExamples.HubAgentsDialog, variant: 'hubAgentsDialog' as const },
	HubInviteDialog: { ...headerExamples.HubInviteDialog, variant: 'hubInviteDialog' as const },
	HubPlansPage: { ...headerExamples.HubPlansPage, variant: 'hubPlansPage' as const },
	HubPlanDetailDialog: {
		...headerExamples.HubPlanDetailDialog,
		variant: 'hubPlanDetailDialog' as const
	},
	HubPlansDialog: { ...headerExamples.HubPlansDialog, variant: 'hubPlansDialog' as const },
	HubComputerDetailDialog: {
		...headerExamples.HubComputerDetailDialog,
		variant: 'hubComputerDetailDialog' as const
	},
	HubNewProjectDialog: {
		...headerExamples.HubNewProjectDialog,
		variant: 'hubNewProjectDialog' as const
	},
	HubViewSpecDialog: {
		...headerExamples.HubViewSpecDialog,
		variant: 'hubViewSpecDialog' as const
	},
	HubWorkDialog: {
		...headerExamples.HubWorkDialog,
		variant: 'hubWorkDialog' as const
	}
};
