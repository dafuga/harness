import type { ProjectPreviewRequest } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
import type { AppViewerReader } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
import type { Snippet } from 'svelte';
import type { ProjectCommitBuildContext } from './partCommitBuild.types';
import type { ExplorerResult } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
import type {
	PrototypeRequest,
	ReviewReader
} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
// @harness-uid u_u3mne4fgyr
import type { FleetQuotaUsageEntry } from '../../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';
import type { HomeProviderPreference } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { ProjectSummary } from 'collaboration';
import type { LinkedHome } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type {
	HomeAgent,
	HomeChatReceipt,
	HomeSection,
	HomeOpenAsk,
	HomePlan,
	HomeReminder,
	HomeRun,
	HomePastDue,
	HomeSubscription,
	HomeTrackerProject,
	OpenHomeSection,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { DesktopProject } from '../../../../../desktop/src/models/projects-sessions/ProjectContext.types';
import type { soonestWork } from './hubHomePresentation';

export type { LinkedHome };

export interface HomeView {
	overview: OverviewSnapshot | null;
	agents: HomeAgent[] | null;
	/** The open structured asks: what "needs you" counts and what the Agents card lists. */
	openAsks: HomeOpenAsk[];
	/** Personal reminders; null until a computer that lists them has answered. */
	reminders: HomeReminder[] | null;
	/** Tracker agent values Daniel added as sessions he created himself. */
	controlled: string[];
	plans: HomePlan[] | null;
	/** Future runs only. */
	schedule: HomeRun[] | null;
	/** Work whose time has passed: running, queued in launch order, or blocked. */
	pastDue: HomePastDue[];
	quota: HomeSubscription[] | null;
	projects: ProjectSummary[] | null;
	projectsFailed: boolean;
	projectDirectory?: HomeTrackerProject[];
	native?: {
		review?: ReviewReader;
		prototypeRequest?: PrototypeRequest;
		projectPreviewHost?: string;
		projectPreviewRequest?: ProjectPreviewRequest;
		projects: DesktopProject[] | null;
		openProject: (id: string) => void;
		projectBusy: boolean;
		notices: string[];
		/** Why this device's own board is empty, while its computer has not answered. */
		boardNotice?: string;
	};
	trackerProjects: Extract<OverviewSnapshot, { status: 'ready' }> | null;
	projectSnapshots: Record<string, ProjectSnapshot>;
	work: ReturnType<typeof soonestWork>;
	owner: boolean;
	needsMac: boolean;
	/** Computers linked to this account, online or not. */
	linkedComputers: number;
	connectMacHref?: string;
	/** The last answer of the linked computers; null until the first one arrives. */
	computers: LinkedHome | null;
	trackerConnected: boolean;
	quotaConnected: boolean;
	/** Model use each computer counted; absent until a linked computer reports it. */
	quotaUsage?: FleetQuotaUsageEntry[];
	providerPreference?: HomeProviderPreference;
	now: number;
}

/** Adds or removes a session Daniel created himself, so it is listed under Agents. */
export type ChangeSession = (id: string, add: boolean) => Promise<void>;
export type ReadHomeProject = (projectId: string) => Promise<ProjectSnapshot>;
export type ProjectsPageProps = {
	readApps?: AppViewerReader;
	trustedAppHosts?: Readonly<Record<string, readonly string[]>>;
	view: HomeView;
	commitBuild?: ProjectCommitBuildContext;
	commitBuildFetch?: typeof fetch;
	readProject?: ReadHomeProject;
	readExplorer?: () => Promise<ExplorerResult>;
	prototypeLivePages?: Partial<Record<string, Snippet>>;
};

export interface HomeCardsProps {
	view: HomeView;
	open: OpenHomeSection;
	send: SendHomeChat;
	receipt: (id: string) => Promise<HomeChatReceipt>;
	needsOnly?: boolean;
}

export interface ReadHomeResult {
	granted: boolean;
	/** The client could not verify this read because its request failed. */
	transient?: true;
	/** The account that was authorized for this projection. */
	actorId?: string;
	snapshot: OwnerHomeSnapshot | null;
	controlled?: string[];
	outgoingDrafts?: boolean;
	/** The Hub pushes change notices to this account. */
	live?: boolean;
}

export type {
	OpenHomeSection,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

export type HomeDialogProps = {
	selected: HomeSection;
	view: HomeView;
	agentId?: string;
	open: OpenHomeSection;
	send: SendHomeChat;
	changeSession?: ChangeSession;
	receipt: (id: string) => Promise<HomeChatReceipt>;
	readProject?: ReadHomeProject;
	reload: () => void;
	close: () => void;
	/** The Mac and iPhone apps' own ways to open or add a project. */
	projectActions?: Snippet;
};
