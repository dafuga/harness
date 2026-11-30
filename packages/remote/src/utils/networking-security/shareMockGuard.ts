// @harness-uid u_zkujtpomff
import { ShareMockProductionError } from '../../models/networking-security/ShareMockProductionError';
import type {
	ShareMockContext,
	ShareMockMode
} from '../../models/networking-security/ShareTransport.types';

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const PRODUCTION_ENV_KEYS = ['NODE_ENV', 'HARNESS_ENVIRONMENT', 'HARNESS_HUB_ENV'] as const;

function parseHostUrl(trimmed: string): URL | null {
	const hasScheme = trimmed.includes('://');
	try {
		const url = new URL(hasScheme ? trimmed : `http://${trimmed}`);
		return hasScheme && url.protocol !== 'http:' && url.protocol !== 'https:' ? null : url;
	} catch {
		return null;
	}
}

/** True only for loopback hostnames/IPs (localhost, 127.0.0.1, ::1, [::1]) with optional port. */
export function isLoopbackHost(host: string): boolean {
	const trimmed = host.trim();
	if (!trimmed || /\s/.test(trimmed)) {
		return false;
	}
	if (trimmed === '::1') {
		return true;
	}
	const url = parseHostUrl(trimmed);
	return Boolean(url && !url.username && !url.password && LOOPBACK_HOSTNAMES.has(url.hostname));
}

function assertNonProductionEnv(
	env: Record<string, string | undefined>,
	context: ShareMockContext
): void {
	for (const key of PRODUCTION_ENV_KEYS) {
		if (env[key]?.trim().toLowerCase() === 'production') {
			throw new ShareMockProductionError(`Mock mode forbidden when ${key}=production`);
		}
	}
	if (context.isProductionBuild === true) {
		throw new ShareMockProductionError('Mock mode forbidden in production builds');
	}
}

function assertLoopbackContext(
	env: Record<string, string | undefined>,
	context: ShareMockContext
): void {
	const origin = env.HARNESS_PUBLIC_ORIGIN?.trim();
	if (origin && !isLoopbackHost(origin)) {
		throw new ShareMockProductionError(
			`Mock mode forbidden for non-loopback HARNESS_PUBLIC_ORIGIN: ${origin}`
		);
	}
	const host = context.host?.trim();
	if (host) {
		if (!isLoopbackHost(host)) {
			throw new ShareMockProductionError(`Mock mode forbidden for non-loopback host: ${host}`);
		}
		return;
	}
	if (context.isTestRuntime !== true) {
		throw new ShareMockProductionError(
			'Mock mode requires an explicit loopback host or test runtime'
		);
	}
}

/**
 * Resolves HARNESS_SHARE_MOCK=1 and fails closed with ShareMockProductionError in any production
 * environment, production build, non-loopback origin/host, or missing host outside test runtimes.
 */
export function shareMockGuard(
	env: Record<string, string | undefined>,
	context: ShareMockContext
): ShareMockMode {
	const flag = env.HARNESS_SHARE_MOCK?.trim().toLowerCase();
	if (flag !== '1' && flag !== 'true') {
		return { enabled: false, badge: null, logPrefix: '' };
	}
	assertNonProductionEnv(env, context);
	assertLoopbackContext(env, context);
	return { enabled: true, badge: 'MOCK', logPrefix: '[MOCK]' };
}

/** Alias for shareMockGuard matching cross-user-sharing.md. */
export const resolveShareMockMode = shareMockGuard;
