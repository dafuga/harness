// @harness-uid u_ogolapbprx
import type { RequestSessionService } from '../../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import type { PersonalMockStore } from '../../../lib/projects-sessions/personalMockStore';

export interface PersonalApiDeps {
	ownerId?: string;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	/** Null unless HARNESS_PERSONAL_MOCK=1 resolved to mock mode. */
	store: PersonalMockStore | null;
	/** When true on live Hub, returns a 200 live empty personal shell instead of 503. */
	allowLiveFallback?: boolean;
}

/** Private environment values as the Hub reads them; only string values are used. */
export type PersonalPrivateEnv = Record<
	string,
	string | number | boolean | object | null | undefined
>;
