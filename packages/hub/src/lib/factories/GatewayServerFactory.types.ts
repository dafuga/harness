export type GatewayErrorCode =
	| 'RATE_LIMITED'
	| 'LIMIT_STORE_DOWN'
	| 'UNAUTHORIZED'
	| 'HOST_RECEIPT_MISSING';

export type GatewayState =
	| 'received'
	| 'validating'
	| 'checkingRateLimit'
	| 'routed'
	| 'answered'
	| 'rateLimited'
	| 'refused';

export type GatewayMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type GatewayTarget = 'auth' | 'remote' | 'projects' | 'unknown';

export interface GatewayRequestInput {
	method: string;
	pathname: string;
	actor: string;
	authorizedScope: string;
	correlationId: string;
}

export interface ValidatedGatewayRequest {
	method: GatewayMethod;
	pathname: string;
	actor: string;
	authorizedScope: string;
	correlationId: string;
	target: GatewayTarget;
}

export interface GatewayRateLimitInput {
	validated: ValidatedGatewayRequest;
	serverSettings: { maxRequests: number; windowSeconds: number } | null;
	record: { available: boolean; currentCount?: number; retryAfterSeconds?: number } | null;
}

export interface RateLimitIntent {
	table: 'hub_rate_limits';
	actor: string;
	authorizedScope: string;
	correlationId: string;
	pathname: string;
	nextCount: number;
	maxRequests: number;
	windowSeconds: number;
}

export interface RateLimitHostReceipt {
	trusted: boolean;
	confirmed: boolean;
	table: string;
	actor: string;
	authorizedScope: string;
	correlationId: string;
}

export type GatewayRateLimitOutcome =
	| { status: 'verified'; receipt: RateLimitHostReceipt }
	| { status: 'skipped'; reason: 'non-post' | 'unlisted-route' }
	| { status: 'rate-limited'; retryAfterSeconds: number }
	| { status: 'unavailable'; reason: 'missing-store' | 'missing-secret' | 'store-error' };

export interface RoutedRequestIntent {
	kind: 'routedRequestIntent';
	route: '/api/[...path]';
	pathname: string;
	method: GatewayMethod;
	target: GatewayTarget;
	actor: string;
	authorizedScope: string;
	correlationId: string;
	rateLimitStatus: 'verified' | 'skipped';
}

export interface AnswerHostReceipt {
	trusted: boolean;
	correlationId: string;
	target: GatewayTarget;
	authorizedScope: string;
	status: number;
}

export type GatewayResult<T> =
	| { ok: true; state: GatewayState; value: T }
	| {
			ok: false;
			state: GatewayState;
			code: GatewayErrorCode;
			message: string;
			retryAfterSeconds?: number;
	  };
