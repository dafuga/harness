import type {
	AppsApprovalRecord,
	AppsBuildOpenIntent,
	AppsProjectRecord,
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../../../../lib/factories/AppsServerFactory.types';
import type { OverviewDeps } from '../../../tracker-overview/trackerOverviewPolicy.types';
import type { AppsServerReceipt } from './appsStore.types';

export type AppsRouteAction = 'list' | 'open' | 'start' | 'release' | 'builds' | 'build-open';

export interface AppsRouteStore {
	getProject(projectId: string): Promise<AppsProjectRecord | null>;
	getApproval?(projectId: string, env: string, version: string): Promise<AppsApprovalRecord | null>;
	getReceipt?(projectId: string, idempotencyKey: string): Promise<AppsServerReceipt | null>;
	getIntent?(key: string): Promise<AppsReleaseIntent | null>;
	getOutcome?(key: string): Promise<AppsReleaseOutcome | null>;
	getBuildIntent?(key: string): Promise<AppsBuildOpenIntent | null>;
	saveIntent?(intent: AppsReleaseIntent): Promise<void>;
	saveOutcome?(outcome: AppsReleaseOutcome): Promise<void>;
	saveBuildIntent?(intent: AppsBuildOpenIntent): Promise<void>;
}

export interface AppsServerDeps {
	sessions: OverviewDeps['sessions'];
	store: AppsRouteStore | null;
	ownerId?: string;
}
