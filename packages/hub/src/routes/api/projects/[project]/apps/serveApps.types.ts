import type {
	AppsApprovalRecord,
	AppsProjectRecord,
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../../../../lib/factories/AppsServerFactory.types';
import type { OverviewDeps } from '../../../tracker-overview/trackerOverviewPolicy.types';
import type { AppsServerReceipt } from './appsStore.types';

export type AppsRouteAction = 'list' | 'open' | 'start' | 'release';

export interface AppsRouteStore {
	getProject(projectId: string): Promise<AppsProjectRecord | null>;
	getApproval?(projectId: string, env: string, version: string): Promise<AppsApprovalRecord | null>;
	getReceipt?(projectId: string, idempotencyKey: string): Promise<AppsServerReceipt | null>;
	getIntent?(key: string): Promise<AppsReleaseIntent | null>;
	getOutcome?(key: string): Promise<AppsReleaseOutcome | null>;
	saveIntent?(intent: AppsReleaseIntent): Promise<void>;
	saveOutcome?(outcome: AppsReleaseOutcome): Promise<void>;
}

export interface AppsServerDeps {
	sessions: OverviewDeps['sessions'];
	store: AppsRouteStore | null;
}
