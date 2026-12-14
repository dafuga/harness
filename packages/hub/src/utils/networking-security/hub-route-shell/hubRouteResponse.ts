import { hubHttpFailure } from '../../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hubHttp } from '../hub-http/hubHttp';
import type { HubRouteHeadersMode, HubRouteResponseOptions } from './hubRouteShell.types';

const PRIVATE_HEADERS: Record<string, string> = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff'
};

export const CONTRACT_ERROR_MAP: Record<string, { code: string; status: number }> = {
	INVALID_REQUEST: { code: 'invalid-input', status: 400 },
	MALFORMED_REQUEST: { code: 'invalid-input', status: 400 },
	UNAUTHENTICATED: { code: 'session-required', status: 401 },
	UNAUTHORIZED: { code: 'forbidden', status: 403 },
	NOT_FOUND: { code: 'not-found', status: 404 },
	RATE_LIMITED: { code: 'rate-limited', status: 429 },
	COLLABORATION_DISABLED: { code: 'collaboration-disabled', status: 503 },
	REMOTE_DISABLED: { code: 'remote-disabled', status: 503 },
	PERSONAL_UNAVAILABLE: { code: 'personal-unavailable', status: 503 },
	UNAVAILABLE: { code: 'unavailable', status: 503 }
};

/** Builds a non-cached JSON response preserving Hub or private cache/referrer headers and cookies. */
export function hubRouteResponse(value: unknown, options: HubRouteResponseOptions = {}): Response {
	const status = options.status ?? 200;
	const response =
		options.headers === 'private'
			? Response.json(value, { status, headers: PRIVATE_HEADERS })
			: hubHttp(value, status);
	for (const cookie of options.cookies ?? []) response.headers.append('Set-Cookie', cookie);
	return response;
}

/** Maps factory contract error codes and Hub coded errors to safe HTTP JSON responses. */
export function hubRouteError(error: unknown, headers: HubRouteHeadersMode = 'hub'): Response {
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	const mapped = Object.hasOwn(CONTRACT_ERROR_MAP, code) ? CONTRACT_ERROR_MAP[code] : undefined;
	if (mapped) {
		const response = hubRouteResponse({ error: mapped.code }, { status: mapped.status, headers });
		if (mapped.status === 429) response.headers.set('Retry-After', '60');
		return response;
	}
	const response = hubHttpFailure(error);
	if (headers === 'private') response.headers.set('Cache-Control', 'private, no-store');
	return response;
}
