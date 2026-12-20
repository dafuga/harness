import { expect, test, vi } from 'vitest';
import {
	confirmAnswerReceipt,
	confirmRateLimitReceipt,
	evaluateRateLimit,
	hasUnsafeGatewayPath,
	routeGatewayRequest,
	validateGatewayRequest
} from '../../src/lib/factories/GatewayServerFactory';
import { serveHubApiGateway } from '../../src/lib/factories/hubApiFactoryHandlers';

const baseInput = {
	method: 'POST',
	pathname: '/api/projects',
	actor: 'actor-1',
	authorizedScope: 'api:gateway',
	correlationId: 'corr-gw-1'
};

test('validates gateway actor, scope, correlation id, method, and path safety', () => {
	expect(validateGatewayRequest({ ...baseInput, actor: ' ' })).toMatchObject({
		ok: false,
		state: 'refused',
		code: 'UNAUTHORIZED'
	});
	expect(validateGatewayRequest({ ...baseInput, authorizedScope: '' })).toMatchObject({
		ok: false,
		code: 'UNAUTHORIZED'
	});
	expect(validateGatewayRequest({ ...baseInput, method: 'TRACE' })).toMatchObject({
		ok: false,
		code: 'UNAUTHORIZED'
	});
	for (const badPath of [
		'/other',
		'/api/projects/%2e%2e',
		'/api/projects/a%2fb',
		'/api/projects/%E0%A4%A',
		'/api/projects\\x'
	]) {
		expect(hasUnsafeGatewayPath(badPath), badPath).toBe(true);
		expect(validateGatewayRequest({ ...baseInput, pathname: badPath })).toMatchObject({
			ok: false,
			code: 'UNAUTHORIZED'
		});
	}
	expect(validateGatewayRequest({ ...baseInput, pathname: '/api/auth/challenge' })).toMatchObject({
		ok: true,
		state: 'checkingRateLimit',
		value: { target: 'auth' }
	});
});

test('evaluates rate limit, emits retry guidance, and refuses when store is down', () => {
	const validated = validateGatewayRequest(baseInput);
	expect(validated.ok).toBe(true);
	if (!validated.ok) return;
	const settings = { maxRequests: 10, windowSeconds: 60 };
	expect(
		evaluateRateLimit({ validated: validated.value, serverSettings: settings, record: null })
	).toMatchObject({ ok: false, state: 'refused', code: 'LIMIT_STORE_DOWN' });
	expect(
		evaluateRateLimit({
			validated: validated.value,
			serverSettings: settings,
			record: { available: false }
		})
	).toMatchObject({ ok: false, state: 'refused', code: 'LIMIT_STORE_DOWN' });
	expect(
		evaluateRateLimit({
			validated: validated.value,
			serverSettings: settings,
			record: { available: true, currentCount: 10, retryAfterSeconds: 42 }
		})
	).toMatchObject({ ok: false, state: 'rateLimited', code: 'RATE_LIMITED', retryAfterSeconds: 42 });
	expect(
		evaluateRateLimit({
			validated: validated.value,
			serverSettings: settings,
			record: { available: true, currentCount: 3 }
		})
	).toMatchObject({
		ok: true,
		value: {
			decision: 'allow',
			rateLimitIntent: { table: 'hub_rate_limits', nextCount: 4, correlationId: 'corr-gw-1' }
		}
	});
});

test('distinguishes verified, skipped, rate-limited, and unavailable rate-limit outcomes', () => {
	const validated = validateGatewayRequest(baseInput);
	expect(validated.ok).toBe(true);
	if (!validated.ok) return;
	const rateIntent = {
		table: 'hub_rate_limits' as const,
		actor: 'actor-1',
		authorizedScope: 'api:gateway',
		correlationId: 'corr-gw-1'
	};
	expect(confirmRateLimitReceipt(rateIntent, null)).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(
		routeGatewayRequest(validated.value, { status: 'unavailable', reason: 'missing-store' })
	).toMatchObject({ ok: false, state: 'refused', code: 'LIMIT_STORE_DOWN' });
	expect(
		routeGatewayRequest(validated.value, { status: 'rate-limited', retryAfterSeconds: 60 })
	).toMatchObject({ ok: false, state: 'rateLimited', code: 'RATE_LIMITED' });
	expect(
		routeGatewayRequest(validated.value, {
			status: 'verified',
			receipt: { ...rateIntent, trusted: false, confirmed: true }
		})
	).toMatchObject({ ok: false, code: 'HOST_RECEIPT_MISSING' });
	expect(
		routeGatewayRequest(validated.value, { status: 'skipped', reason: 'non-post' })
	).toMatchObject({ ok: true, state: 'routed', value: { rateLimitStatus: 'skipped' } });
});

test('requires matching trusted downstream answer receipt after verified rate-limit receipt', () => {
	const validated = validateGatewayRequest(baseInput);
	expect(validated.ok).toBe(true);
	if (!validated.ok) return;
	const receipt = {
		table: 'hub_rate_limits' as const,
		actor: 'actor-1',
		authorizedScope: 'api:gateway',
		correlationId: 'corr-gw-1',
		trusted: true,
		confirmed: true
	};
	const routed = routeGatewayRequest(validated.value, { status: 'verified', receipt });
	expect(routed.ok).toBe(true);
	if (!routed.ok) return;
	expect(routed.value.rateLimitStatus).toBe('verified');
	expect(confirmAnswerReceipt(routed.value, null)).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(
		confirmAnswerReceipt(routed.value, {
			trusted: true,
			correlationId: 'corr-gw-1',
			target: 'auth',
			authorizedScope: 'api:gateway',
			status: 200
		})
	).toMatchObject({ ok: false, code: 'HOST_RECEIPT_MISSING' });
	expect(
		confirmAnswerReceipt(routed.value, {
			trusted: true,
			correlationId: 'corr-gw-1',
			target: 'projects',
			authorizedScope: 'api:gateway',
			status: 200
		})
	).toEqual({
		ok: true,
		state: 'answered',
		value: { correlationId: 'corr-gw-1', target: 'projects', status: 200 }
	});
});

test('serveHubApiGateway rejects malformed escapes before rate limit and keeps 429/503 refusals', async () => {
	const first = vi
		.fn()
		.mockResolvedValueOnce({ count: 11 })
		.mockRejectedValueOnce(new Error('down'));
	const DB = { prepare: () => ({ bind: () => ({ first }) }) };
	const platform = { env: { DB, HARNESS_SESSION_SECRET: 'fixture' } } as unknown as App.Platform;
	const badEscape = await serveHubApiGateway({
		request: new Request('https://hub.example/api/projects/%E0%A4%A', { method: 'GET' }),
		platform
	});
	expect(badEscape.status).toBe(400);
	expect(badEscape.headers.get('cache-control')).toBe('no-store');
	expect(first).not.toHaveBeenCalled();

	const challenge = {
		request: new Request('https://hub.example/api/auth/challenge', { method: 'POST' }),
		platform
	};
	const limited = await serveHubApiGateway(challenge);
	expect(limited.status).toBe(429);
	expect(limited.headers.get('retry-after')).toBe('60');
	const down = await serveHubApiGateway(challenge);
	expect(down.status).toBe(503);
	expect(down.headers.get('cache-control')).toBe('no-store');
});
