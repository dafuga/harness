import type { RequestSessionService } from '../../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import type { PersonalMockStore } from '../../../lib/projects-sessions/personalMockStore';
import type { PersonalBucket } from '../../../lib/projects-sessions/hubPersonalStore.types';

export interface PersonalApiDeps {
	ownerId?: string;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	/** Null unless HARNESS_PERSONAL_MOCK=1 resolved to mock mode. */
	store: PersonalMockStore | null;
	/** Owner-only persistent bucket used on live Hub when mock mode is off. */
	bucket?: PersonalBucket;
	/** When true on live Hub without a bucket, returns a 200 live empty personal shell instead of 503. */
	allowLiveFallback?: boolean;
}
