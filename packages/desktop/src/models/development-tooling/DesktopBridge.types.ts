// @harness-uid u_7pcvf7nfhp
import type { LiveActivity } from '../../../../../src/core/activityTypes';
import type {
	CacheStatus,
	DesktopProject,
	HumanCommentDraft,
	HumanCommentResult,
	NativeHostedStatus,
	ProjectCapabilities,
	ProjectContext
} from '../projects-sessions/ProjectContext.types';
import type {
	ApprovalInfo,
	EntityDetail,
	HistoryEvent,
	ProjectSnapshot,
	ProviderState,
	ThreadInfo,
	ThreadMessage
} from './Desktop.types';
import type { DeploymentBridge } from './Deployment.types';
import type { GameDesktopBridge } from '../game-authoring/GameDesktopBridge.types';
import type {
	EntityEvidenceQuery,
	EntityEvidenceResult,
	EvidenceArtifactQuery,
	EvidenceArtifactResult
} from '../verification-evidence/DesktopEvidence.types';
import type { ProjectTaskRequest } from '../projects-sessions/ProjectTask.types';
import type { RunEvent } from './RunContext.types';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { TrackerInboxSource } from './TrackerInbox.types';
import type { channels } from './DesktopBridgeValues';
import type {
	DesignCanvasData,
	DesignCanvasPage
} from '$reports/utils/planning-collaboration/designCanvas.types';
import type {
	ApprovalDraft,
	DesignCanvasRequest,
	EntityQuery,
	ImageQuery,
	NativeProjectPreviewRequest,
	NativePrototypeRequest,
	PlanDraft,
	ProjectRunRequest,
	RevisionQuery,
	RunRequest,
	SourceFile,
	SourceQuery,
	ThreadDraft,
	ThreadQuery
} from './DesktopBridgeRequests.types';

export type ChannelName = (typeof channels)[keyof typeof channels];

export type {
	ApprovalDraft,
	DesignCanvasRequest,
	EntityQuery,
	ImageQuery,
	NativeProjectPreviewRequest,
	NativePrototypeRequest,
	PlanDraft,
	ProjectRunRequest,
	ProposedContract,
	RevisionQuery,
	RunRequest,
	SourceFile,
	SourceQuery,
	ThreadDraft,
	ThreadQuery
} from './DesktopBridgeRequests.types';

/** What the preload script exposes as `window.harness`. Without it a page is a preview. */
export interface DesktopBridge extends GameDesktopBridge, DeploymentBridge {
	/** Live registrations of the selected repository; absent on unsupported hosts. */
	agentActivity?(input: ProjectContext): Promise<Pick<LiveActivity, 'sampledAt' | 'agents'>>;
	onCacheStatus?(listener: (event: CacheStatus) => void): () => void;
	history?(
		input: EntityQuery & { page: number; branch?: string }
	): Promise<{ entries: HistoryEvent[]; complete: boolean; nextPage: number | null }>;
	hostedStatus?(): Promise<NativeHostedStatus>;
	connectHosted?(input?: { google?: boolean }): Promise<NativeHostedStatus>;
	disconnectHosted?(): Promise<NativeHostedStatus>;
	/** The design canvases of this computer's checkout; absent for hosted and paired projects. */
	designCanvases?(input: DesignCanvasRequest): Promise<DesignCanvasPage>;
	/** The local tracker's read-only overview; takes no input. Absent on hosts without a local tracker. */
	projectOverview?(): Promise<OverviewSnapshot>;
	homeSnapshot?(): Promise<OwnerHomeSnapshot>;
	/** The signed-in account's preview of a design attached to an open Tracker ask. */
	homeAskDesign?(input: { id: string }): Promise<DesignCanvasData | null>;
	prototypeRequest?: NativePrototypeRequest;
	projectPreviewRequest?: NativeProjectPreviewRequest;
	/** Lowercase hostname of the current trusted Hub account origin, when signed in. */
	projectPreviewHost?: string;
	/** Electron preload reader for the signed-in Hub account hostname. */
	readProjectPreviewHost?(): Promise<string | undefined>;
	homeOutgoing?: HomeOutgoingSource;
	homeChat?(input: HomeChatInput): Promise<HomeChatReceipt>;
	personalTasks?: (input: Record<string, unknown>) => Promise<unknown>;
	/** Direct inbox access on this Mac through the trusted local transport. */
	trackerInbox?: TrackerInboxSource;
	pendingComments?(input?: ProjectContext): Promise<HumanCommentResult[]>;
	listProjects?(): Promise<DesktopProject[]>;
	selectProject?(input: { projectId: string }): Promise<ProjectSnapshot>;
	capabilities?(input?: ProjectContext): Promise<ProjectCapabilities>;
	addComment?(input: HumanCommentDraft): Promise<HumanCommentResult>;
	/** Recorded runtime evidence of an entity; absent where a backend cannot read it. */
	evidence?(input: EntityEvidenceQuery): Promise<EntityEvidenceResult>;
	/** The checked bytes of one capture that an evidence answer named. */
	artifact?(input: EvidenceArtifactQuery): Promise<EvidenceArtifactResult>;
	openProject(): Promise<ProjectSnapshot | null>;
	snapshot(input: RevisionQuery): Promise<ProjectSnapshot>;
	entity(input: EntityQuery): Promise<EntityDetail>;
	source(input: SourceQuery): Promise<SourceFile>;
	image(input: ImageQuery): Promise<Uint8Array>;
	createPlan(input: PlanDraft): Promise<EntityDetail>;
	openThread(input: ThreadDraft): Promise<ThreadInfo>;
	messages(input: ThreadQuery): Promise<ThreadMessage[]>;
	approve(input: ApprovalDraft): Promise<ApprovalInfo>;
	providers(): Promise<ProviderState[]>;
	startRun(input: RunRequest | ProjectRunRequest | ProjectTaskRequest): Promise<{ runId: string }>;
	cancelRun(input: { runId: string; projectId?: string }): Promise<boolean>;
	onRunEvent(listener: (event: RunEvent) => void): () => void;
}
export {
	type CreatedEntity,
	type RunPhase,
	type RunEvent,
	type ProjectTaskRequest,
	channels,
	runEventChannel,
	cacheEventChannel
} from './DesktopBridgeValues';
