// @harness-uid u_72cflul75q
import type {
	PersonalMockContext,
	PersonalMockEnv,
	PersonalMockState
} from './personalMockGuard.types';

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** Thrown when mock mode is requested on a production build, environment or non-local host. */
export class PersonalMockProductionError extends Error {
	constructor(reason: string) {
		super(`Personal mock mode refused: ${reason}`);
		this.name = 'PersonalMockProductionError';
	}
}

/**
 * Resolves the Work/Personal mock switch. Mock mode needs HARNESS_PERSONAL_MOCK=1 and is
 * refused, by throwing, whenever the build, environment or host looks like production.
 */
export function resolvePersonalMockMode(
	env: PersonalMockEnv,
	context: PersonalMockContext = {}
): PersonalMockState {
	if (env.HARNESS_PERSONAL_MOCK !== '1') return { enabled: false, badge: null, logPrefix: '' };
	const reason = productionReason(env, context);
	if (reason) throw new PersonalMockProductionError(reason);
	return { enabled: true, badge: 'MOCK', logPrefix: '[MOCK]' };
}

export const personalMockGuard = resolvePersonalMockMode;

function productionReason(env: PersonalMockEnv, context: PersonalMockContext): string | null {
	if (env.NODE_ENV === 'production') return 'NODE_ENV is production';
	if (env.HARNESS_HUB_ENV === 'production') return 'HARNESS_HUB_ENV is production';
	if (env.HARNESS_ENVIRONMENT === 'production') return 'HARNESS_ENVIRONMENT is production';
	if (context.isProductionBuild === true) return 'this is a production build';
	if (context.host !== undefined && !loopbackHosts.has(context.host.toLowerCase())) {
		return 'the host is not a local loopback address';
	}
	return null;
}
