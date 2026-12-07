// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from './PageHeader.types';
import { HubAgentsPage } from './PageHeader.examples/HubAgentsPage';
import { toolbarExamples } from './PageHeader.examples/toolbarExamples';
import { HubInviteDialog } from './PageHeader.examples/HubInviteDialog';
import { HubSettingsHomePage } from './PageHeader.examples/HubSettingsHomePage';
import { PrivateTakeoverDialog } from './PageHeader.examples/PrivateTakeoverDialog';
import { HubBrowserViewerDialog } from './PageHeader.examples/HubBrowserViewerDialog';
import { HubNotificationSettingsDialog } from './PageHeader.examples/HubNotificationSettingsDialog';
import { VaultRequestReviewDialog } from './PageHeader.examples/VaultRequestReviewDialog';
import { HubMembersPage } from './PageHeader.examples/HubMembersPage';
import { HubAgentsDialog } from './PageHeader.examples/HubAgentsDialog';
import { HubPlansPage } from './PageHeader.examples/HubPlansPage';
import { HubPlanDetailDialog } from './PageHeader.examples/HubPlanDetailDialog';
import { HubComputerDetailDialog } from './PageHeader.examples/HubComputerDetailDialog';
import { HubNewProjectDialog } from './PageHeader.examples/HubNewProjectDialog';
import { HubConfirmAnswerDialog } from './PageHeader.examples/HubConfirmAnswerDialog';
import { HubOtherAnswerDialog } from './PageHeader.examples/HubOtherAnswerDialog';
import { HubPlansDialog } from './PageHeader.examples/HubPlansDialog';
import { HubViewSpecDialog } from './PageHeader.examples/HubViewSpecDialog';
import { HubWorkDialog } from './PageHeader.examples/HubWorkDialog';
import { VaultAddLoginDialog } from './PageHeader.examples/VaultAddLoginDialog';
import { VaultImportDialog } from './PageHeader.examples/VaultImportDialog';
import { HubAccountMenuDialog } from './PageHeader.examples/HubAccountMenuDialog';
import { PhoneConnectionDialog } from './PageHeader.examples/PhoneConnectionDialog';
import { GameSettingsPage } from './PageHeader.examples/GameSettingsPage';
import { FilterDialog } from './PageHeader.examples/FilterDialog';
import { TrackerInboxDetailDialog } from './PageHeader.examples/TrackerInboxDetailDialog';
import { ThreadPage } from './PageHeader.examples/ThreadPage';
import { DeployDialog } from './PageHeader.examples/DeployDialog';
import { ModelPickerDialog } from './PageHeader.examples/ModelPickerDialog';
import { VaultBackupDialog } from './PageHeader.examples/VaultBackupDialog';
import { exampleActions } from './PageHeader.examples/actions';

export const example = {
	title: 'Scheduled tasks',
	subtitle: '6 upcoming · 5 routines',
	get actions() {
		return exampleActions;
	}
};

export const examples = {
	HubAgentsPage,
	...toolbarExamples,
	HubInviteDialog,
	HubSettingsHomePage,
	PrivateTakeoverDialog,
	HubBrowserViewerDialog,
	HubNotificationSettingsDialog,
	VaultRequestReviewDialog,
	HubMembersPage,
	HubAgentsDialog,
	HubPlansPage,
	HubPlanDetailDialog,
	HubComputerDetailDialog,
	HubNewProjectDialog,
	HubConfirmAnswerDialog,
	HubOtherAnswerDialog,
	HubPlansDialog,
	HubViewSpecDialog,
	HubWorkDialog,
	VaultAddLoginDialog,
	VaultImportDialog,
	HubAccountMenuDialog,
	PhoneConnectionDialog,
	GameSettingsPage,
	FilterDialog,
	TrackerInboxDetailDialog,
	ThreadPage,
	DeployDialog,
	ModelPickerDialog,
	VaultBackupDialog
} satisfies Record<string, PageHeaderProps>;
