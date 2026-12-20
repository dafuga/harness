import type { RequestSessionService } from '../verification-evidence/server/auth/request-session-service/RequestSessionService';

/** Server-side gateway binding for signing owner-scoped requests to Tracker hub. */
export interface ComputersGatewayConfig {
	origin: string;
	node: string;
	key: string;
	access?: {
		id: string;
		secret: string;
	};
}

/** Dependencies injected into ComputersServerFactory handlers for real or fixture IO. */
export interface ComputersServerDeps {
	ownerId?: string;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	gateway: ComputersGatewayConfig | null;
	now: number;
	fetcher: typeof fetch;
}
