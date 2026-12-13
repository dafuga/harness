import type { HubPageId } from './hubPagesRoutes.types';

export type { HubPageId };

/**
 * Per-view props mirrored from the installed sources under `pages/` and
 * `components/HubPagesShell.svelte`. The integration test renders them
 * through HubPages and fails if a bag drifts. The composition forwards a
 * caller-supplied bag verbatim and supplies no values of its own; a view
 * whose bag is absent or empty does not render, so built-page sample
 * defaults never reach a live mount.
 */
export interface HubHomePageProps {
	needsYou4?: number;
	blocked1?: number;
	inProgress2?: number;
	agents4?: number;
	value?: string;
	blockedTaskId?: string;
}

export interface HubAgentsPageProps {
	openChat?: () => void;
	openChat2?: () => void;
	openChat3?: () => void;
	openChat4?: () => void;
	triageRequests?: string;
	checkTabletLayout?: string;
	restoreWorkspace?: string;
	testNewPalette?: string;
}

export interface HubNeedsYouAnswerPageProps {
	approveRecommendedUseThisLayoutOnRemainingPages?: () => void;
	reviseRequestChangesBeforeWeContinue?: () => void;
	otherGiveADifferentAnswer?: () => void;
}

export interface HubPlansPageProps {
	planId?: string;
	planId2?: string;
	planId3?: string;
	planId4?: string;
	count4?: string | number;
}

export interface HubProjectsPageProps {
	projectId?: string;
	projectId2?: string;
	projectId3?: string;
	projectId4?: string;
	count4?: number | string;
	project1Name?: string;
	project1Kind?: string;
	project1Status?: string;
	project2Name?: string;
	project2Kind?: string;
	project2Status?: string;
	project3Name?: string;
	project3Kind?: string;
	project3Status?: string;
	project4Name?: string;
	project4Kind?: string;
	project4Status?: string;
}

export interface HubRemindersPageProps {
	newReminder?: () => void;
	open?: () => void;
	open2?: () => void;
	open3?: () => void;
	open4?: () => void;
	reviewReleaseNotes?: string;
	setFocusBlock?: string;
	checkSyncStatus?: string;
	sharePaletteDraft?: string;
}

export interface HubScheduledPageProps {
	all?: () => void;
	tracker?: () => void;
	claude?: () => void;
	openChat?: () => void;
	openChat2?: () => void;
	openChat3?: () => void;
	openChat4?: () => void;
	morningSync?: string;
	reviewWork?: string;
	afternoonCheck?: string;
	weeklyNotes?: string;
	count4?: number;
}

export interface HubSettingsPageProps {
	appearance?: () => void;
	manage?: () => void;
	open?: () => void;
	download?: () => void;
	lightMode?: string;
	value?: string;
	value2?: string;
	macApp?: string;
}

export interface HubTaskDetailPageProps {
	openChat?: () => void;
	statusRunning?: string;
	allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOne?: string;
}

export interface HubTasksPageProps {
	taskId?: string;
	taskId2?: string;
	taskId3?: string;
	taskId4?: string;
	checkTabletLayout?: string;
	setReminderTime?: string;
	restoreWorkspace?: string;
	testNewPalette?: string;
}

export interface HubProjectDetailPageProps {
	projectId?: string;
	apps3?: () => void;
	changeHistory?: () => void;
	open?: () => void;
	open2?: () => void;
	open3?: () => void;
	count3Apps?: string;
	projectName?: string;
	projectDescription?: string;
	app1Name?: string;
	app1Kind?: string;
	app2Name?: string;
	app2Kind?: string;
	app3Name?: string;
	app3Kind?: string;
}

export interface HubVaultPageProps {
	pending?: () => void;
	history?: () => void;
	review?: () => void;
	review2?: () => void;
	review3?: () => void;
	review4?: () => void;
	signInToMail?: string;
	linkCalendar?: string;
	readTaskBoard?: string;
	exportServiceLog?: string;
}

/**
 * Shell props from HubPagesShell, without its children snippet. `pathname`
 * is the current route path; the shell uses it alone to pick the active
 * destination.
 */
export interface HubPagesShellProps {
	pathname?: string;
	workScope?: () => void;
	personalScope?: () => void;
	account?: () => void;
	chiefOfStaff?: () => void;
	morePhone?: () => void;
	accountIdentityNameAvatar?: string;
	activeScopeWorkPersonal?: string;
}

/** Caller-supplied props for the active view; only the active bag is read. */
export interface HubPagesViews {
	home?: HubHomePageProps;
	agents?: HubAgentsPageProps;
	needsYouAnswer?: HubNeedsYouAnswerPageProps;
	plans?: HubPlansPageProps;
	projects?: HubProjectsPageProps;
	reminders?: HubRemindersPageProps;
	scheduled?: HubScheduledPageProps;
	settings?: HubSettingsPageProps;
	taskDetail?: HubTaskDetailPageProps;
	tasks?: HubTasksPageProps;
	projectDetail?: HubProjectDetailPageProps;
	vault?: HubVaultPageProps;
}

/**
 * HubPages inputs. `page` wins over `pathname`, which wins over `route`;
 * both paths resolve with hubPageForRoute. The current pathname is also
 * forwarded to the shell. Only the shell renders when no page resolves or
 * the active view bag is absent or empty. Nothing here activates a page
 * on its own: mounting HubPages with factory-backed bags is the caller's
 * decision; the live layout does not mount it yet.
 */
export interface HubPagesProps {
	page?: HubPageId;
	pathname?: string;
	route?: string;
	shell?: HubPagesShellProps;
	views?: HubPagesViews;
}
