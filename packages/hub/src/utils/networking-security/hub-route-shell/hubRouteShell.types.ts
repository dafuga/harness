import type { Actor } from 'collaboration';
import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';
import type { SessionRecord } from '../../../models/accounts-access/HubAuthStore.types';

export type HubRouteAuthMode = 'none' | 'session' | 'owner' | 'browser';
export type HubRouteHeadersMode = 'hub' | 'private';

export interface HubRouteSessionResolver {
	resolve(request: Request): Promise<SessionRecord | null>;
	crossOrigin(request: Request): boolean;
}

export type HubRouteRateLimit = (input: {
	request: Request;
	db?: D1Database;
	secret?: string;
	ip?: string;
	now?: number;
}) => Promise<Response | null>;

export interface HubRouteResponseOptions {
	status?: number;
	headers?: HubRouteHeadersMode;
	cookies?: string[];
}

export interface HubRouteAuthOptions {
	auth: HubRouteAuthMode;
	originCheck: boolean;
	headers: HubRouteHeadersMode;
	sessions?: HubRouteSessionResolver | null;
}

export type HubRouteAuthOutcome =
	| { ok: true; session: SessionRecord | null; actor: Actor | null }
	| { ok: false; response: Response };

export interface HubRouteContext<TBody = undefined> {
	request: Request;
	env: HubEnv;
	session: SessionRecord | null;
	actor: Actor | null;
	body: TBody;
}

export interface HubRouteOptions {
	method?: string | readonly string[];
	methodError?: 'method-not-allowed' | 'method-denied';
	auth?: HubRouteAuthMode;
	originCheck?: boolean;
	readBody?: 'json' | 'none';
	headers?: HubRouteHeadersMode;
	rateLimit?: boolean;
	sessions?: HubRouteSessionResolver | null;
	rateLimiter?: HubRouteRateLimit;
	env?: HubEnv;
}
