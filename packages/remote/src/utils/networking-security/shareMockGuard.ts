// @harness-uid u_zkujtpomff
import type {
	ShareMockContext,
	ShareMockMode
} from '../../models/networking-security/ShareTransport.types';

/** True only for loopback hostnames/IPs (localhost, 127.0.0.1, ::1, [::1]) with optional port. */
export function isLoopbackHost(host: string): boolean {
	void host;
	throw new Error('Not implemented');
}

/**
 * Resolves HARNESS_SHARE_MOCK=1 and fails closed with ShareMockProductionError in any production
 * environment, production build, non-loopback origin/host, or missing host outside test runtimes.
 */
export function shareMockGuard(
	env: Record<string, string | undefined>,
	context: ShareMockContext
): ShareMockMode {
	void env;
	void context;
	throw new Error('Not implemented');
}

/** Alias for shareMockGuard matching cross-user-sharing.md. */
export const resolveShareMockMode = shareMockGuard;
