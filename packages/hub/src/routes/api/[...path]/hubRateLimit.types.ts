import type { RateLimitHostReceipt } from '../../../lib/factories/GatewayServerFactory.types';

export interface HubRateLimitInput {
	request: Request;
	db?: D1Database;
	secret?: string;
	ip?: string;
	now?: number;
}

export interface HubRateLimitContext {
	actor: string;
	authorizedScope: string;
	correlationId: string;
}

export type HubRateLimitDecision =
	| { status: 'skipped'; reason: 'non-post' | 'unlisted-route' }
	| {
			status: 'verified';
			count: number;
			limit: number;
			windowSeconds: 60;
			receipt: RateLimitHostReceipt;
	  }
	| {
			status: 'rate-limited';
			count: number | null;
			limit: number;
			retryAfterSeconds: 60;
			response: Response;
	  }
	| { status: 'unavailable'; reason: 'missing-store' | 'missing-secret' | 'store-error' };
