// @harness-uid u_hl03apitypes
import type { RequestSessionService } from '../../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import type { HubListsStorePort } from '../../../lib/projects-sessions/hubListsStore.types';

export interface ListsApiDeps {
	ownerId?: string;
	sessions?: Pick<RequestSessionService, 'resolve'> | null;
	/** Null when neither mock mode nor a bound live bucket resolves for this request. */
	store: HubListsStorePort | null;
}

/** The slice of the Hub environment that decides which lists store serves a request. */
export interface ListsStoreEnvConfig {
	CACHE?: Pick<R2Bucket, 'get' | 'put'>;
	ACCOUNT_SYNC?: DurableObjectNamespace;
	isProductionBuild?: boolean;
}
